package paymenthttp

import (
	"context"
	"net/http"
	"net/http/httptest"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"zubekobo.local/pay/internal/provider"
)

// Hold the first four calls until released, even after cancellation.
// A fifth dispatch is a test failure and must never block the test.
type stalled struct {
	calls   atomic.Int32
	entered chan context.Context
	release chan struct{}
}

func (p *stalled) Lookup(ctx context.Context, ref string) (provider.Status, error) {
	if p.calls.Add(1) <= 4 {
		p.entered <- ctx
		<-p.release
	}
	return provider.Success, nil
}

func (p *stalled) Submit(ctx context.Context, ref string, _ provider.PaymentRequest) (provider.Status, error) {
	return p.Lookup(ctx, ref)
}

func asyncCall(h http.Handler, r *http.Request) <-chan int {
	done := make(chan int, 1)
	go func() {
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		done <- w.Code
	}()
	return done
}

func waitFor[T any](t *testing.T, ch <-chan T) T {
	t.Helper()
	select {
	case v := <-ch:
		return v
	case <-time.After(2 * time.Second):
		t.Fatal("call blocked")
	}
	var zero T
	return zero
}

func TestDispatchLimit(t *testing.T) {
	p := &stalled{entered: make(chan context.Context, 4), release: make(chan struct{})}
	release := sync.OnceFunc(func() { close(p.release) })
	defer release()
	c, h := fixture(t, p)
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	first := asyncCall(h, c.request("PUT", path, body, 1).WithContext(ctx))
	worker := waitFor(t, p.entered)
	var others []<-chan int
	for i := 2; i <= 4; i++ {
		others = append(others, asyncCall(h, c.request("GET", path, "", i)))
		waitFor(t, p.entered)
	}
	if code := waitFor(t, asyncCall(h, c.request("GET", path, "", 5))); code != 503 {
		t.Fatalf("saturated GET returned %d", code)
	}
	cancel()
	waitFor(t, worker.Done())
	if code := waitFor(t, first); code != 503 {
		t.Fatalf("cancelled call returned %d", code)
	}
	check(t, h, c.request("PUT", path, body, 6), 503)
	check(t, h, c.request("PUT", path, body, 6), 401)
	if p.calls.Load() != 4 {
		t.Fatal("excess calls reached provider")
	}
	release()
	for _, done := range others {
		if code := waitFor(t, done); code != 200 {
			t.Fatalf("unrelated call returned %d", code)
		}
	}
	check(t, h, c.request("PUT", path, body, 7), 200)
}

// G3 exercises a local batch. The HTTP handler itself never queues requests.
type batchProbe struct {
	spy
	active  atomic.Int32
	peak    atomic.Int32
	entered chan struct{}
	proceed chan struct{}
	exited  chan struct{}
}

func (p *batchProbe) Lookup(ctx context.Context, _ string) (provider.Status, error) {
	active := p.active.Add(1)
	for peak := p.peak.Load(); active > peak; peak = p.peak.Load() {
		if p.peak.CompareAndSwap(peak, active) {
			break
		}
	}
	defer func() { p.active.Add(-1); p.exited <- struct{}{} }()
	p.entered <- struct{}{}
	select {
	case <-ctx.Done():
		return "", ctx.Err()
	case <-p.proceed:
		return provider.Success, nil
	}
}

func TestLookupBatch(t *testing.T) {
	for _, tc := range []struct {
		name     string
		complete int
	}{{"all", 100}, {"cancel halfway", 50}} {
		t.Run(tc.name, func(t *testing.T) {
			ctx, cancel := context.WithCancel(context.Background())
			defer cancel()
			p := &batchProbe{entered: make(chan struct{}, 100), proceed: make(chan struct{}, 100), exited: make(chan struct{}, 100)}
			c, h := fixture(t, p)
			jobs := make(chan int, 100)
			for i := range 100 {
				jobs <- i + 1
			}
			close(jobs)
			results := make(chan int, 100)
			var workers sync.WaitGroup
			for range 4 {
				workers.Add(1)
				go func() {
					defer workers.Done()
					for n := range jobs {
						if ctx.Err() != nil {
							return
						}
						w := httptest.NewRecorder()
						h.ServeHTTP(w, c.request("GET", path, "", n).WithContext(ctx))
						results <- w.Code
					}
				}()
			}
			go func() { workers.Wait(); close(results) }()
			// Admit four first. Release exactly one completed lookup per step.
			for range 4 {
				waitFor(t, p.entered)
			}
			for i := range tc.complete {
				p.proceed <- struct{}{}
				if code := waitFor(t, results); code != 200 {
					t.Fatalf("lookup %d returned %d", i, code)
				}
				if i+4 < 100 {
					waitFor(t, p.entered)
				}
			}
			cancel()
			total := tc.complete
			if total < 100 {
				total += 4
			}
			for i := tc.complete; i < total; i++ {
				if code := waitFor(t, results); code != 503 {
					t.Fatalf("cancelled lookup returned %d", code)
				}
			}
			select {
			case _, ok := <-results:
				if ok {
					t.Fatal("unexpected extra result")
				}
			case <-time.After(2 * time.Second):
				t.Fatal("batch workers did not exit")
			}
			for range total {
				waitFor(t, p.exited)
			}
			// The provider's exit signal can precede the dispatcher's deferred cleanup.
			slots := h.(*handler).slots
			for range 4 {
				select {
				case slots <- struct{}{}:
				case <-time.After(2 * time.Second):
					t.Fatal("dispatcher leaked capacity")
				}
			}
			for range 4 {
				<-slots
			}
			if p.peak.Load() != 4 || p.active.Load() != 0 {
				t.Fatalf("peak=%d active=%d", p.peak.Load(), p.active.Load())
			}
		})
	}
}

type brokenLookup struct{ spy }

func (*brokenLookup) Lookup(context.Context, string) (provider.Status, error) {
	panic("synthetic provider failure")
}

func TestWorkerFailure(t *testing.T) {
	c, h := fixture(t, new(brokenLookup))
	for n := range 4 {
		w := check(t, h, c.request("GET", path, "", n), 503)
		if w.Body.Len() != 0 {
			t.Fatal("provider error details exposed")
		}
	}
	check(t, h, c.request("PUT", path, body, 5), 200)
}
