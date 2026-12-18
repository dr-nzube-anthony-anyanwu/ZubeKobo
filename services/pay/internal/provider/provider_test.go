package provider

import (
	"context"
	"errors"
	"sync"
	"testing"
	"time"
)

func fixture() PaymentRequest {
	return PaymentRequest{PaymentID: "00000000-0000-4000-8000-000000000001", AmountKobo: 2_000_000, Currency: "NGN", Scenario: ImmediateSuccess}
}

func TestDecisions(t *testing.T) {
	for _, tc := range []struct {
		scenario     Scenario
		first, final Status
	}{
		{ImmediateSuccess, Success, Success},
		{ImmediateFailure, Failed, Failed},
		{DelayedSuccess, Pending, Success},
		{DelayedFailure, Pending, Failed},
	} {
		t.Run(string(tc.scenario), func(t *testing.T) {
			ctx := context.Background()
			start := time.Unix(1000, 0)
			now := start
			var sim Provider = New(func() time.Time { return now }, 1)
			req := fixture()
			req.Scenario = tc.scenario
			if got, err := sim.Submit(ctx, "ref-1", req); got != tc.first || err != nil {
				t.Fatalf("submit %q %v", got, err)
			}
			now = start.Add(3 * time.Second)
			if got, err := sim.Submit(ctx, "ref-1", req); got != tc.first || err != nil {
				t.Fatalf("retry %q %v", got, err)
			}
			now = start.Add(5*time.Second - time.Nanosecond)
			if got, err := sim.Lookup(ctx, "ref-1"); got != tc.first || err != nil {
				t.Fatalf("early %q %v", got, err)
			}
			now = start.Add(5 * time.Second)
			for range 2 {
				if got, err := sim.Lookup(ctx, "ref-1"); got != tc.final || err != nil {
					t.Fatalf("lookup %q %v", got, err)
				}
			}
			now = start
			if got, err := sim.Submit(ctx, "ref-1", req); got != tc.final || err != nil {
				t.Fatalf("regression %q %v", got, err)
			}
		})
	}
}

func TestLostReplyAndConflict(t *testing.T) {
	ctx := context.Background()
	sim := New(time.Now, 1)
	req := fixture()
	sim.Submit(ctx, "ref", req) // Deliberately discard the first reply.
	changes := []PaymentRequest{req, req, req, req}
	changes[0].AmountKobo++
	changes[1].Scenario = ImmediateFailure
	changes[2].PaymentID = "00000000-0000-4000-8000-000000000002"
	changes[3].Currency = "USD"
	for _, changed := range changes {
		if got, err := sim.Submit(ctx, "ref", changed); !errors.Is(err, ErrConflict) || got != "" {
			t.Fatalf("conflict %q %v", got, err)
		}
	}
	if _, err := sim.Submit(ctx, "other", req); !errors.Is(err, ErrCapacity) {
		t.Fatal("capacity")
	}
	if got, err := sim.Lookup(ctx, "ref"); got != Success || err != nil {
		t.Fatal("lost decision")
	}
}

func TestInvalidAndCancelledRequestsCannotClaim(t *testing.T) {
	ctx := context.Background()
	sim := New(time.Now, 1)
	req := fixture()
	invalid := []PaymentRequest{req, req, req, req, req, req, req}
	invalid[0].AmountKobo = 0
	invalid[1].AmountKobo = 100_000_001
	invalid[2].Scenario = "CUSTOM"
	invalid[3].PaymentID = "bad"
	invalid[4].Currency = "USD"
	invalid[5].PaymentID = "00000000-0000-0000-0000-000000000000"
	invalid[6].AmountKobo = -1
	for _, bad := range invalid {
		if _, err := sim.Submit(ctx, "ref", bad); !errors.Is(err, ErrInvalid) {
			t.Fatal("invalid accepted")
		}
	}
	if _, err := sim.Submit(ctx, "../bad", req); !errors.Is(err, ErrInvalid) {
		t.Fatal("invalid reference")
	}
	if got, err := sim.Lookup(ctx, "../bad"); got != "" || !errors.Is(err, ErrInvalid) {
		t.Fatal("invalid lookup reference")
	}
	cancelled, cancel := context.WithCancel(ctx)
	cancel()
	if _, err := sim.Submit(cancelled, "ref", req); !errors.Is(err, context.Canceled) {
		t.Fatal("cancel ignored")
	}
	expired, stop := context.WithDeadline(ctx, time.Unix(1, 0))
	defer stop()
	if _, err := sim.Lookup(expired, "ref"); !errors.Is(err, context.DeadlineExceeded) {
		t.Fatal("deadline ignored")
	}
	if got, err := sim.Lookup(ctx, "ref"); got != "" || !errors.Is(err, ErrMissing) {
		t.Fatal("miss must never mean failure")
	}
}

func TestConcurrentReplays(t *testing.T) {
	sim := New(time.Now, 1)
	var group sync.WaitGroup
	for range 32 {
		group.Add(1)
		go func() {
			defer group.Done()
			if got, err := sim.Submit(context.Background(), "same", fixture()); got != Success || err != nil {
				t.Errorf("replay %q %v", got, err)
			}
		}()
	}
	group.Wait()
}
