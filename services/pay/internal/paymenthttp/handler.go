// Package paymenthttp implements the internal simulator protocol without a listener.
package paymenthttp

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"strings"
	"time"

	"zubekobo.local/pay/internal/provider"
)

const prefix = "/internal/v1/payments/"
const maxBody = 16 << 10
const maxActive = 4

type handler struct {
	provider provider.Provider
	auth     verifier
	slots    chan struct{}
}

// New binds a single handler to a Java-Go service key and its replay window.
func New(p provider.Provider, key []byte, now func() time.Time) (http.Handler, error) {
	if p == nil || now == nil || len(key) != 32 || bytes.Equal(key, make([]byte, 32)) {
		return nil, errors.New("invalid payment handler configuration")
	}
	return &handler{
		provider: p,
		auth:     verifier{key: bytes.Clone(key), now: now, seen: make(map[string]int64)},
		slots:    make(chan struct{}, maxActive),
	}, nil
}

func (h *handler) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	if r.TLS == nil {
		w.WriteHeader(401)
		return
	}
	if r.Method != "GET" && r.Method != "PUT" {
		w.Header().Set("Allow", "GET, PUT")
		w.WriteHeader(405)
		return
	}
	ref, ok := strings.CutPrefix(r.URL.Path, prefix)
	if !ok || !provider.ValidReference(ref) || r.RequestURI != r.URL.Path || r.URL.RawQuery != "" || r.URL.ForceQuery || r.URL.RawPath != "" {
		w.WriteHeader(400)
		return
	}
	if len(r.Header.Values("Content-Encoding")) != 0 ||
		(r.Method == "PUT" && single(r, "Content-Type") != "application/json") {
		w.WriteHeader(415)
		return
	}
	data, err := io.ReadAll(io.LimitReader(r.Body, maxBody+1))
	if err != nil {
		w.WriteHeader(400)
		return
	}
	if len(data) > maxBody {
		w.WriteHeader(413)
		return
	}
	remaining, code := h.auth.verify(r, data)
	if code != 0 {
		w.WriteHeader(code)
		return
	}
	trace := single(r, "X-Trace-Id")
	w.Header().Set("X-Trace-Id", trace)
	ctx, cancel := context.WithTimeout(r.Context(), remaining)
	defer cancel()
	ctx = context.WithValue(ctx, traceKey{}, trace)
	if ctx.Err() != nil {
		w.WriteHeader(503)
		return
	}
	var req provider.PaymentRequest
	if r.Method == "GET" {
		if len(data) != 0 {
			w.WriteHeader(400)
			return
		}
	} else {
		req, ok = decode(data)
		if !ok {
			w.WriteHeader(400)
			return
		}
	}
	status, err := h.dispatch(ctx, r.Method, ref, req)
	if ctx.Err() != nil {
		w.WriteHeader(503)
		return
	}
	switch {
	case errors.Is(err, provider.ErrConflict):
		w.WriteHeader(409)
	case errors.Is(err, provider.ErrMissing):
		w.WriteHeader(404)
	case errors.Is(err, provider.ErrInvalid):
		w.WriteHeader(400)
	case err != nil || (status != provider.Pending && status != provider.Failed && status != provider.Success):
		w.WriteHeader(503)
	default:
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(map[string]provider.Status{"status": status})
	}
}

type traceKey struct{}

// Decode exact field names once each. Ordinary struct decoding accepts
// case variants and silently overwrites duplicate fields.
func decode(data []byte) (provider.PaymentRequest, bool) {
	var req provider.PaymentRequest
	fields := map[string]any{"paymentId": &req.PaymentID, "amountKobo": &req.AmountKobo, "currency": &req.Currency, "scenario": &req.Scenario}
	d := json.NewDecoder(bytes.NewReader(data))
	if tok, err := d.Token(); err != nil || tok != json.Delim('{') {
		return req, false
	}
	for d.More() {
		tok, err := d.Token()
		name, ok := tok.(string)
		if err != nil || !ok || fields[name] == nil || d.Decode(fields[name]) != nil {
			return req, false
		}
		delete(fields, name)
	}
	if tok, err := d.Token(); err != nil || tok != json.Delim('}') || len(fields) != 0 {
		return req, false
	}
	_, err := d.Token()
	return req, err == io.EOF && req.Valid()
}
