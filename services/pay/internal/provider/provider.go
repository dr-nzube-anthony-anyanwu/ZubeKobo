// Package provider simulates synthetic NGN decisions. It never changes balances.
package provider

import (
	"context"
	"errors"
	"os"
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

const decisionDelay = 5 * time.Second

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
	ErrStorage  = errors.New("provider state unavailable")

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

// Simulator serializes acceptance and final decisions, including durable writes.
type Simulator struct {
	mu          sync.Mutex
	now         func() time.Time
	capacity    int
	records     map[string]*record
	file        *os.File
	unavailable bool
}

func New(now func() time.Time, capacity int) *Simulator {
	return &Simulator{now: now, capacity: capacity, records: make(map[string]*record)}
}

// ValidReference checks the identifier shared by submission and lookup.
func ValidReference(ref string) bool { return reference.MatchString(ref) }

// Valid checks a new payment before dispatch.
func (r PaymentRequest) Valid() bool {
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
	if !ValidReference(ref) {
		return "", ErrInvalid
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if err := ctx.Err(); err != nil {
		return "", err
	}
	if s.unavailable {
		return "", ErrStorage
	}
	if previous, ok := s.records[ref]; ok {
		if previous.request != req {
			return "", ErrConflict
		}
		return s.resolve(ref, previous)
	}
	if !req.Valid() {
		return "", ErrInvalid
	}
	if len(s.records) >= s.capacity {
		return "", ErrCapacity
	}
	now := s.now().UTC()
	entry := &record{request: req, accepted: now, status: Pending}
	entry.resolve(now)
	if err := s.persist(ref, entry); err != nil {
		return "", err
	}
	s.records[ref] = entry
	return entry.status, nil
}

func (s *Simulator) Lookup(ctx context.Context, ref string) (Status, error) {
	if !ValidReference(ref) {
		return "", ErrInvalid
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if err := ctx.Err(); err != nil {
		return "", err
	}
	if s.unavailable {
		return "", ErrStorage
	}
	entry, ok := s.records[ref]
	if !ok {
		return "", ErrMissing
	}
	return s.resolve(ref, entry)
}

func (s *Simulator) resolve(ref string, entry *record) (Status, error) {
	next := *entry
	if next.resolve(s.now()) != entry.status {
		if err := s.persist(ref, &next); err != nil {
			return "", err
		}
		*entry = next
	}
	return entry.status, nil
}

// Called under the simulator lock. A final outcome survives later clock changes.
func (r *record) resolve(now time.Time) Status {
	if r.status != Pending {
		return r.status
	}
	switch r.request.Scenario {
	case DelayedSuccess, DelayedFailure:
		if now.Sub(r.accepted) < decisionDelay {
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
