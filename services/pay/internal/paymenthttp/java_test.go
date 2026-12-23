//go:build java

package paymenthttp

import (
	"bufio"
	"bytes"
	"context"
	"crypto/rand"
	"crypto/tls"
	"io"
	"net/http"
	"os/exec"
	"path/filepath"
	"testing"
	"time"

	"zubekobo.local/pay/internal/provider"
)

// TestJavaSigner compiles the actual core signer and passes a fresh key on stdin.
// No key or request proof is stored in files, command arguments or test output.
func TestJavaSigner(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), time.Minute)
	defer cancel()
	classes := t.TempDir()
	source := func(tree, name string) string {
		return filepath.Join("..", "..", "..", "core", "src", tree, "java", "ng", "zubekobo", "core", name+".java")
	}
	compile := exec.CommandContext(ctx, "javac", "--release", "21", "-d", classes, source("main", "ProviderSigner"), source("test", "ProviderWireFixture"))
	if err := compile.Run(); err != nil {
		t.Fatalf("compile signer fixture with JDK 21: %v", err)
	}
	key := make([]byte, 32)
	if _, err := rand.Read(key); err != nil {
		t.Fatal(err)
	}
	run := exec.CommandContext(ctx, "java", "-cp", classes, "ng.zubekobo.core.ProviderWireFixture")
	run.Stdin = bytes.NewReader(key)
	wire, err := run.Output()
	if err != nil {
		t.Fatalf("Java fixture failed: %v", err)
	}
	reader := bufio.NewReader(bytes.NewReader(wire))
	now := time.UnixMilli(1800000000000)
	clock := func() time.Time { return now }
	h, err := New(provider.New(clock, 1), key, clock)
	if err != nil {
		t.Fatal(err)
	}
	for i, want := range []int{200, 200, 409, 200} {
		r, err := http.ReadRequest(reader)
		if err != nil {
			t.Fatalf("invalid fixture request %d", i)
		}
		r.TLS = &tls.ConnectionState{}
		if i == 3 {
			now = now.Add(5 * time.Second)
		}
		data, err := io.ReadAll(r.Body)
		r.Body.Close()
		if err != nil {
			t.Fatal("incomplete request")
		}
		send := func(payload []byte, code int) string {
			t.Helper()
			r.Body = io.NopCloser(bytes.NewReader(payload))
			return check(t, h, r, code).Body.String()
		}
		if i == 0 {
			send(bytes.Replace(data, []byte("DELAYED_SUCCESS"), []byte("DELAYED_FAILURE"), 1), 401)
		}
		reply := send(data, want)
		if i == 0 {
			send(data, 401)
		}
		if i < 2 && reply != "{\"status\":\"PENDING\"}\n" {
			t.Fatal("expected pending payment")
		}
		if i == 3 && reply != "{\"status\":\"SUCCESS\"}\n" {
			t.Fatal("original reference did not resolve")
		}
	}
	if _, err := reader.ReadByte(); err != io.EOF {
		t.Fatal("unexpected extra fixture data")
	}
}
