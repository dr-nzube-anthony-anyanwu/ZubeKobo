package service

import (
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"crypto/tls"
	"crypto/x509"
	"encoding/base64"
	"encoding/hex"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
	"time"
)

// signedRequest follows contracts/provider-v1.md independently of the Java signer.
func signedRequest(t *testing.T, key []byte, method, base, ref, body string) *http.Request {
	t.Helper()
	path := "/internal/v1/payments/" + ref
	now := time.Now().UnixMilli()
	nonce := make([]byte, 16)
	rand.Read(nonce)
	digest := sha256.Sum256([]byte(body))
	ts, deadline := strconv.FormatInt(now, 10), strconv.FormatInt(now+2500, 10)
	trace := "trace-" + hex.EncodeToString(nonce[:4])
	canonical := strings.Join([]string{"pay-v1", method, path, ts, deadline, hex.EncodeToString(nonce), trace,
		hex.EncodeToString(digest[:])}, "\n")
	mac := hmac.New(sha256.New, key)
	mac.Write([]byte(canonical))
	r, err := http.NewRequest(method, base+path, strings.NewReader(body))
	if err != nil {
		t.Fatal(err)
	}
	if method == "PUT" {
		r.Header.Set("Content-Type", "application/json")
	}
	r.Header.Set("X-Timestamp", ts)
	r.Header.Set("X-Deadline", deadline)
	r.Header.Set("X-Nonce", hex.EncodeToString(nonce))
	r.Header.Set("X-Trace-Id", trace)
	r.Header.Set("X-Signature", hex.EncodeToString(mac.Sum(nil)))
	return r
}

func pinnedClient(t *testing.T, certFile string) *http.Client {
	t.Helper()
	pem, err := os.ReadFile(certFile)
	if err != nil {
		t.Fatal(err)
	}
	pool := x509.NewCertPool()
	if !pool.AppendCertsFromPEM(pem) {
		t.Fatal("certificate not loaded")
	}
	return &http.Client{Timeout: 5 * time.Second,
		Transport: &http.Transport{TLSClientConfig: &tls.Config{RootCAs: pool, MinVersion: tls.VersionTLS13}}}
}

type running struct {
	addr string
	stop context.CancelFunc
	done chan error
}

func start(t *testing.T, cfg Config) running {
	t.Helper()
	ctx, cancel := context.WithCancel(context.Background())
	ready := make(chan string, 1)
	done := make(chan error, 1)
	go func() { done <- Run(ctx, cfg, func(addr string) { ready <- addr }) }()
	select {
	case addr := <-ready:
		return running{addr: addr, stop: cancel, done: done}
	case err := <-done:
		cancel()
		t.Fatalf("service did not start: %v", err)
	case <-time.After(10 * time.Second):
		cancel()
		t.Fatal("service start timed out")
	}
	return running{}
}

func status(t *testing.T, client *http.Client, r *http.Request) (int, string) {
	t.Helper()
	resp, err := client.Do(r)
	if err != nil {
		t.Fatal(err)
	}
	defer resp.Body.Close()
	body, _ := io.ReadAll(resp.Body)
	return resp.StatusCode, strings.TrimSpace(string(body))
}

func TestInitCreatesKeysOnceAndNeverOverwrites(t *testing.T) {
	dir := t.TempDir()
	if err := Init(dir); err != nil {
		t.Fatal(err)
	}
	for _, name := range []string{KeyFile, CertFile, TLSKeyFile} {
		if info, err := os.Stat(filepath.Join(dir, name)); err != nil || info.Size() == 0 {
			t.Fatalf("missing %s", name)
		}
	}
	key, _ := os.ReadFile(filepath.Join(dir, KeyFile))
	if raw, err := base64.StdEncoding.DecodeString(strings.TrimSpace(string(key))); err != nil || len(raw) != 32 {
		t.Fatal("signing key must be 32 random bytes in base64")
	}
	if err := Init(dir); err == nil {
		t.Fatal("a second Init must refuse to replace existing keys")
	}
	after, _ := os.ReadFile(filepath.Join(dir, KeyFile))
	if string(after) != string(key) {
		t.Fatal("existing key changed")
	}
}

func TestServesSignedRequestsOverPinnedTLSAndSurvivesRestart(t *testing.T) {
	secrets, state := t.TempDir(), t.TempDir()
	if err := Init(secrets); err != nil {
		t.Fatal(err)
	}
	cfg := Config{Addr: "127.0.0.1:0", SecretsDir: secrets, StateDir: state, Capacity: 100}
	svc := start(t, cfg)
	key, err := LoadKey(filepath.Join(secrets, KeyFile))
	if err != nil {
		t.Fatal(err)
	}
	client := pinnedClient(t, filepath.Join(secrets, CertFile))
	base := "https://" + svc.addr
	body := `{"paymentId":"6f1f0d2c-3a4b-4c5d-8e9f-0a1b2c3d4e5f","amountKobo":500000,"currency":"NGN","scenario":"IMMEDIATE_SUCCESS"}`

	if code, got := status(t, client, signedRequest(t, key, "PUT", base, "bill-ref-1", body)); code != 200 || got != `{"status":"SUCCESS"}` {
		t.Fatalf("PUT got %d %s", code, got)
	}
	// A client that does not pin the certificate is refused before any request is sent.
	if _, err := http.DefaultClient.Do(signedRequest(t, key, "GET", base, "bill-ref-1", "")); err == nil {
		t.Fatal("unpinned client must fail TLS verification")
	}
	// A wrong key is rejected even over the pinned channel.
	wrong := make([]byte, 32)
	rand.Read(wrong)
	if code, _ := status(t, client, signedRequest(t, wrong, "GET", base, "bill-ref-1", "")); code != 401 {
		t.Fatalf("wrong key got %d", code)
	}
	// Only one instance may own the journal: the same address cannot be bound twice.
	if err := Run(context.Background(), Config{Addr: svc.addr, SecretsDir: secrets, StateDir: state, Capacity: 100}, nil); err == nil {
		t.Fatal("second instance on the same address must fail")
	}

	svc.stop()
	if err := <-svc.done; err != nil {
		t.Fatalf("clean shutdown failed: %v", err)
	}
	restarted := start(t, Config{Addr: "127.0.0.1:0", SecretsDir: secrets, StateDir: state, Capacity: 100})
	defer restarted.stop()
	if code, got := status(t, client, signedRequest(t, key, "GET", "https://"+restarted.addr, "bill-ref-1", "")); code != 200 || got != `{"status":"SUCCESS"}` {
		t.Fatalf("after restart got %d %s", code, got)
	}
}

func TestRunRefusesMissingKeys(t *testing.T) {
	err := Run(context.Background(), Config{Addr: "127.0.0.1:0", SecretsDir: t.TempDir(), StateDir: t.TempDir(), Capacity: 10}, nil)
	if err == nil {
		t.Fatal("missing keys must stop startup")
	}
}
