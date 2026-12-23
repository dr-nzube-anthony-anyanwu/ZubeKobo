package paymenthttp

import (
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"crypto/tls"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"zubekobo.local/pay/internal/provider"
)

const path = "/internal/v1/payments/ref-1"
const body = `{"paymentId":"00000000-0000-4000-8000-000000000001","amountKobo":100,"currency":"NGN","scenario":"IMMEDIATE_SUCCESS"}`

type spy struct{ calls atomic.Int32 }

func (s *spy) Submit(context.Context, string, provider.PaymentRequest) (provider.Status, error) {
	s.calls.Add(1)
	return provider.Success, nil
}
func (s *spy) Lookup(context.Context, string) (provider.Status, error) {
	s.calls.Add(1)
	return provider.Success, nil
}

type client struct {
	key []byte
	now time.Time
}

func fixture(t *testing.T, p provider.Provider) (*client, http.Handler) {
	t.Helper()
	c := &client{make([]byte, 32), time.Unix(1800000000, 0)}
	if _, err := rand.Read(c.key); err != nil {
		t.Fatal(err)
	}
	h, err := New(p, c.key, func() time.Time { return c.now })
	if err != nil {
		t.Fatal(err)
	}
	return c, h
}

// Independent stand-in for the future Java caller.
func (c *client) request(method, target, data string, n int) *http.Request {
	r := httptest.NewRequest(method, target, strings.NewReader(data))
	r.TLS = &tls.ConnectionState{}
	if method == "PUT" {
		r.Header.Set("Content-Type", "application/json")
	}
	stamp := strconv.FormatInt(c.now.UnixMilli(), 10)
	end := strconv.FormatInt(c.now.Add(3*time.Second).UnixMilli(), 10)
	nonce := fmt.Sprintf("%032x", n)
	r.Header.Set("X-Timestamp", stamp)
	r.Header.Set("X-Deadline", end)
	r.Header.Set("X-Nonce", nonce)
	r.Header.Set("X-Trace-Id", "trace-1")
	mac := hmac.New(sha256.New, c.key)
	fmt.Fprintf(mac, "pay-v1\n%s\n%s\n%s\n%s\n%s\ntrace-1\n%x", method, target, stamp, end, nonce, sha256.Sum256([]byte(data)))
	r.Header.Set("X-Signature", fmt.Sprintf("%x", mac.Sum(nil)))
	return r
}
func check(t *testing.T, h http.Handler, r *http.Request, want int) *httptest.ResponseRecorder {
	t.Helper()
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	if w.Code != want {
		t.Errorf("want %d got %d", want, w.Code)
	}
	return w
}

func TestRejectedBeforeProvider(t *testing.T) {
	s := new(spy)
	c, h := fixture(t, s)
	for name, change := range map[string]func(*http.Request){
		"unsigned":  func(r *http.Request) { r.Header.Del("X-Signature") },
		"no TLS":    func(r *http.Request) { r.TLS = nil },
		"duplicate": func(r *http.Request) { r.Header.Add("X-Nonce", r.Header.Get("X-Nonce")) },
		"nonce":     func(r *http.Request) { r.Header.Set("X-Nonce", strings.Repeat("a", 32)) },
		"trace":     func(r *http.Request) { r.Header.Set("X-Trace-Id", "trace-2") },
		"deadline":  func(r *http.Request) { r.Header.Set("X-Deadline", strconv.FormatInt(c.now.UnixMilli()+1000, 10)) },
		"path":      func(r *http.Request) { r.URL.Path += "x"; r.RequestURI += "x" },
		"scenario": func(r *http.Request) {
			r.Body = c.request("PUT", path, strings.Replace(body, "SUCCESS", "FAILURE", 1), 1).Body
		},
	} {
		t.Run(name, func(t *testing.T) {
			r := c.request("PUT", path, body, 1)
			change(r)
			check(t, h, r, 401)
		})
	}
	r := c.request("GET", path, "", 2)
	c.now = c.now.Add(3 * time.Second)
	check(t, h, r, 401)
	for i, data := range []string{"", body + body, strings.Replace(body, "100", "1.5", 1), strings.Replace(body, "100", "0", 1), strings.Replace(body, "NGN", "USD", 1), strings.Replace(body, "paymentId", "PaymentId", 1), strings.Replace(body, "SUCCESS", "UNKNOWN", 1), `{"extra":1,` + body[1:], `{"amountKobo":100,` + body[1:]} {
		check(t, h, c.request("PUT", path, data, i+3), 400)
	}
	check(t, h, c.request("GET", path, body, 20), 400)
	check(t, h, c.request("PUT", path+"?x=1", body, 21), 400)
	check(t, h, c.request("PUT", path, strings.Repeat(" ", 16385), 22), 413)
	if n := s.calls.Load(); n != 0 {
		t.Fatalf("%d rejected calls reached provider", n)
	}
}
func TestFreshRetry(t *testing.T) {
	sim := provider.New(time.Now, 1)
	c, h := fixture(t, sim)
	send := func(n int, data string, want int) {
		t.Helper()
		w := check(t, h, c.request("PUT", path, data, n), want)
		if want == 200 && (w.Body.String() != "{\"status\":\"SUCCESS\"}\n" || w.Header().Get("X-Trace-Id") != "trace-1" || w.Header().Get("Cache-Control") != "no-store") {
			t.Error("unexpected response")
		}
	}
	send(1, body, 200)
	send(1, body, 401)
	send(2, body, 200)
	send(3, strings.Replace(body, "100", "101", 1), 409)
	check(t, h, c.request("GET", path, "", 4), 200)
	check(t, h, c.request("GET", path+"x", "", 5), 404)
	check(t, h, c.request("PUT", path+"x", body, 6), 503)
}

func TestConcurrentReplay(t *testing.T) {
	s := new(spy)
	c, h := fixture(t, s)
	results := make(chan int, 16)
	for range cap(results) {
		go func() {
			w := httptest.NewRecorder()
			h.ServeHTTP(w, c.request("PUT", path, body, 1))
			results <- w.Code
		}()
	}
	accepted := 0
	for range cap(results) {
		switch <-results {
		case 200:
			accepted++
		case 401:
		default:
			t.Error("unexpected response")
		}
	}
	if accepted != 1 || s.calls.Load() != 1 {
		t.Error("expected exactly one accepted replay")
	}
}

func TestNonceLimit(t *testing.T) {
	s := new(spy)
	c, h := fixture(t, s)
	for i := range maxNonces {
		check(t, h, c.request("GET", path, "", i), 200)
	}
	check(t, h, c.request("GET", path, "", maxNonces), 503)
	check(t, h, c.request("GET", path, "", 0), 401)
	c.now = c.now.Add(time.Minute)
	check(t, h, c.request("GET", path, "", maxNonces), 200)
}

type contextSpy struct {
	spy
	t *testing.T
}

func (s *contextSpy) Lookup(ctx context.Context, ref string) (provider.Status, error) {
	deadline, ok := ctx.Deadline()
	if !ok || time.Until(deadline) > time.Second || ctx.Value(traceKey{}) != "trace-1" {
		s.t.Error("missing trace or extended deadline")
	}
	return s.spy.Lookup(ctx, ref)
}

func TestDeadlineAndCancellation(t *testing.T) {
	s := &contextSpy{t: t}
	c, h := fixture(t, s)
	r := c.request("GET", path, "", 1)
	c.now = c.now.Add(2 * time.Second)
	check(t, h, r, 200)
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	check(t, h, c.request("GET", path, "", 2).WithContext(ctx), 503)
	if s.calls.Load() != 1 {
		t.Error("cancelled request reached provider")
	}
}

func TestTransportGuards(t *testing.T) {
	s := new(spy)
	c, h := fixture(t, s)
	r := c.request("PUT", path, body, 1)
	r.Method = "GET"
	check(t, h, r, 401)
	r = c.request("PUT", path, body, 2)
	r.Header.Add("Content-Type", "text/plain")
	check(t, h, r, 415)
	check(t, h, c.request("POST", path, body, 3), 405)
	check(t, h, c.request("GET", path+"%2Fextra", "", 4), 400)
	r = c.request("GET", path, "", 5)
	c.now = c.now.Add(-time.Second)
	check(t, h, r, 401)
	if s.calls.Load() != 0 {
		t.Error("invalid transport reached provider")
	}
	// Invalid signatures must not reserve a legitimate caller's nonce.
	check(t, h, c.request("PUT", path, body, 1), 200)
}
