// Package service runs the payment simulator as a local HTTPS service for the Java core.
// Loopback only, TLS 1.3 with a pinned self-signed certificate, HMAC-signed requests and a durable journal.
package service

import (
	"context"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/tls"
	"crypto/x509"
	"crypto/x509/pkix"
	"encoding/base64"
	"encoding/pem"
	"errors"
	"fmt"
	"math/big"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"

	"zubekobo.local/pay/internal/paymenthttp"
	"zubekobo.local/pay/internal/provider"
)

// File names inside the secrets directory. Java reads KeyFile and CertFile, never TLSKeyFile.
const (
	KeyFile     = "signing.key"
	CertFile    = "tls-cert.pem"
	TLSKeyFile  = "tls-key.pem"
	journalName = "provider.journal"
)

type Config struct {
	Addr       string // must be a loopback address
	SecretsDir string
	StateDir   string
	Capacity   int
}

// Init creates a fresh signing key and a self-signed certificate for 127.0.0.1.
// It refuses to replace any existing file, so a configured Java core keeps working.
func Init(dir string) error {
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return err
	}
	for _, name := range []string{KeyFile, CertFile, TLSKeyFile} {
		if _, err := os.Stat(filepath.Join(dir, name)); err == nil {
			return fmt.Errorf("%s already exists; refusing to replace keys", name)
		}
	}
	secret := make([]byte, 32)
	if _, err := rand.Read(secret); err != nil {
		return err
	}
	priv, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		return err
	}
	serial, err := rand.Int(rand.Reader, new(big.Int).Lsh(big.NewInt(1), 120))
	if err != nil {
		return err
	}
	now := time.Now()
	template := &x509.Certificate{
		SerialNumber: serial,
		Subject:      pkix.Name{CommonName: "ZubeKobo local payment simulator"},
		NotBefore:    now.Add(-time.Hour),
		NotAfter:     now.AddDate(2, 0, 0),
		KeyUsage:     x509.KeyUsageDigitalSignature | x509.KeyUsageCertSign,
		ExtKeyUsage:  []x509.ExtKeyUsage{x509.ExtKeyUsageServerAuth},
		IPAddresses:  []net.IP{net.ParseIP("127.0.0.1")},
		// Self-signed and pinned by Java, so it acts as its own trust anchor.
		IsCA:                  true,
		BasicConstraintsValid: true,
	}
	der, err := x509.CreateCertificate(rand.Reader, template, template, &priv.PublicKey, priv)
	if err != nil {
		return err
	}
	keyDER, err := x509.MarshalPKCS8PrivateKey(priv)
	if err != nil {
		return err
	}
	files := map[string][]byte{
		KeyFile:    []byte(base64.StdEncoding.EncodeToString(secret)),
		CertFile:   pem.EncodeToMemory(&pem.Block{Type: "CERTIFICATE", Bytes: der}),
		TLSKeyFile: pem.EncodeToMemory(&pem.Block{Type: "PRIVATE KEY", Bytes: keyDER}),
	}
	for name, data := range files {
		f, err := os.OpenFile(filepath.Join(dir, name), os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0o600)
		if err != nil {
			return err
		}
		_, werr := f.Write(data)
		if cerr := f.Close(); werr == nil {
			werr = cerr
		}
		if werr != nil {
			return werr
		}
	}
	return nil
}

// LoadKey reads the 32-byte shared signing key.
func LoadKey(path string) ([]byte, error) {
	data, err := os.ReadFile(path)
	if err != nil {
		return nil, err
	}
	key, err := base64.StdEncoding.DecodeString(strings.TrimSpace(string(data)))
	if err != nil || len(key) != 32 {
		return nil, errors.New("signing key must be 32 bytes in base64")
	}
	return key, nil
}

// Run serves until ctx ends. ready, if set, receives the bound address.
// Binding happens first: a second instance fails to bind and never opens the journal,
// which keeps the single-writer rule of the provider journal.
func Run(ctx context.Context, cfg Config, ready func(addr string)) error {
	host, _, err := net.SplitHostPort(cfg.Addr)
	if err != nil || net.ParseIP(host) == nil || !net.ParseIP(host).IsLoopback() {
		return errors.New("the simulator listens on a loopback address only")
	}
	key, err := LoadKey(filepath.Join(cfg.SecretsDir, KeyFile))
	if err != nil {
		return fmt.Errorf("signing key unavailable: %w", err)
	}
	cert, err := tls.LoadX509KeyPair(filepath.Join(cfg.SecretsDir, CertFile), filepath.Join(cfg.SecretsDir, TLSKeyFile))
	if err != nil {
		return fmt.Errorf("TLS certificate unavailable: %w", err)
	}
	listener, err := net.Listen("tcp", cfg.Addr)
	if err != nil {
		return fmt.Errorf("cannot bind %s (is another simulator running?): %w", cfg.Addr, err)
	}
	if err := os.MkdirAll(cfg.StateDir, 0o700); err != nil {
		listener.Close()
		return err
	}
	path := filepath.Join(cfg.StateDir, journalName)
	var sim *provider.Simulator
	if _, statErr := os.Stat(path); statErr == nil {
		sim, err = provider.Open(path, time.Now, cfg.Capacity)
	} else {
		sim, err = provider.Create(path, time.Now, cfg.Capacity)
	}
	if err != nil {
		listener.Close()
		return fmt.Errorf("provider journal unavailable (preserve the file and investigate): %w", err)
	}
	handler, err := paymenthttp.New(sim, key, time.Now)
	if err != nil {
		listener.Close()
		sim.Close()
		return err
	}
	server := &http.Server{
		Handler:           handler,
		TLSConfig:         &tls.Config{MinVersion: tls.VersionTLS13, Certificates: []tls.Certificate{cert}},
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       10 * time.Second,
		WriteTimeout:      10 * time.Second,
		IdleTimeout:       30 * time.Second,
		MaxHeaderBytes:    16 << 10,
	}
	served := make(chan error, 1)
	go func() { served <- server.ServeTLS(listener, "", "") }()
	if ready != nil {
		ready(listener.Addr().String())
	}
	select {
	case <-ctx.Done():
	case err := <-served:
		sim.Close()
		return err
	}
	shutdown, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	serr := server.Shutdown(shutdown)
	cerr := sim.Close()
	if serr != nil {
		return serr
	}
	return cerr
}
