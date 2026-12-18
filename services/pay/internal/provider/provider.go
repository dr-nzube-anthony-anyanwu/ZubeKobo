// Package provider simulates synthetic NGN decisions. It never changes balances.
package provider

import (
	"context"
	"errors"
	"regexp"
	"sync"
	"time"
)

type Status string

const (
	Success Status = "SUCCESS"
	Failed  Status = "FAILED"
	Pending Status = "PENDING"
)

type Scenario string

const (
	ImmediateSuccess Scenario = "IMMEDIATE_SUCCESS"
	ImmediateFailure Scenario = "IMMEDIATE_FAILURE"
	DelayedSuccess   Scenario = "DELAYED_SUCCESS"
	DelayedFailure   Scenario = "DELAYED_FAILURE"
)

var (
	ErrInvalid  = errors.New("invalid provider request")
	ErrConflict = errors.New("reference already bound to a different payment")
	ErrMissing  = errors.New("unknown provider reference")
	ErrCapacity = errors.New("simulator at capacity")

	reference = regexp.MustCompile(`^[a-zA-Z0-9_-]{1,64}$`)
	paymentID = regexp.MustCompile(`^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$`)
)

type PaymentRequest struct {
	PaymentID  string
	AmountKobo int64
	Currency   string
	Scenario   Scenario
}

type Provider interface {
	Submit(ctx context.Context, ref string, req PaymentRequest) (Status, error)
	Lookup(ctx context.Context, ref string) (Status, error)
}

type record struct {
	request  PaymentRequest
	accepted time.Time
	status   Status
}

// Simulator retains decisions for one process. Only test fixtures select scenarios.
type Simulator struct {
	mu       sync.Mutex
	now      func() time.Time
	capacity int
	records  map[string]*record
}

func New(now func() time.Time, capacity int) *Simulator {
	return &Simulator{now: now, capacity: capacity, records: make(map[string]*record)}
}

func (r PaymentRequest) valid() bool {
	if r.AmountKobo < 1 || r.AmountKobo > 100_000_000 || r.Currency != "NGN" ||
		!paymentID.MatchString(r.PaymentID) || r.PaymentID == "00000000-0000-0000-0000-000000000000" {
		return false
	}
	switch r.Scenario {
	case ImmediateSuccess, ImmediateFailure, DelayedSuccess, DelayedFailure:
		return true
	}
	return false
}

func (s *Simulator) Submit(ctx context.Context, ref string, req PaymentRequest) (Status, error) {
	if !reference.MatchString(ref) {
		return "", ErrInvalid
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if err := ctx.Err(); err != nil {
		return "", err
	}
	if previous, ok := s.records[ref]; ok {
		if previous.request != req {
			return "", ErrConflict
		}
		return previous.resolve(s.now()), nil
	}
	if !req.valid() {
		return "", ErrInvalid
	}
	if len(s.records) >= s.capacity {
		return "", ErrCapacity
	}
	now := s.now()
	entry := &record{request: req, accepted: now, status: Pending}
	s.records[ref] = entry
	return entry.resolve(now), nil
}

func (s *Simulator) Lookup(ctx context.Context, ref string) (Status, error) {
	if !reference.MatchString(ref) {
		return "", ErrInvalid
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if err := ctx.Err(); err != nil {
		return "", err
	}
	entry, ok := s.records[ref]
	if !ok {
		return "", ErrMissing
	}
	return entry.resolve(s.now()), nil
}

// Called under the simulator lock. A final outcome survives later clock changes.
func (r *record) resolve(now time.Time) Status {
	if r.status != Pending {
		return r.status
	}
	switch r.request.Scenario {
	case DelayedSuccess, DelayedFailure:
		if now.Sub(r.accepted) < 5*time.Second {
			return Pending
		}
	}
	switch r.request.Scenario {
	case ImmediateSuccess, DelayedSuccess:
		r.status = Success
	case ImmediateFailure, DelayedFailure:
		r.status = Failed
	}
	return r.status
}
