package paymenthttp

import (
	"context"
	"errors"
	"net/http"

	"zubekobo.local/pay/internal/provider"
)

var errUnavailable = errors.New("provider dispatch unavailable")

type result struct {
	status provider.Status
	err    error
}

func (h *handler) dispatch(ctx context.Context, method, ref string, req provider.PaymentRequest) (provider.Status, error) {
	// Reserve before spawning. A saturated handler never queues another payment.
	select {
	case h.slots <- struct{}{}:
	default:
		return "", errUnavailable
	}

	// A caller may leave while the provider is still finishing a durable write.
	// Only the worker releases its slot. A late reply cannot block the worker.
	done := make(chan result, 1)
	go func() {
		var reply result
		defer func() {
			// net/http cannot recover panics in a separate goroutine.
			if recover() != nil {
				reply = result{err: errUnavailable}
			}
			<-h.slots
			done <- reply
		}()
		if err := ctx.Err(); err != nil {
			reply.err = err
			return
		}
		if method == http.MethodGet {
			reply.status, reply.err = h.provider.Lookup(ctx, ref)
		} else {
			reply.status, reply.err = h.provider.Submit(ctx, ref, req)
		}
	}()
	select {
	case <-ctx.Done():
		return "", ctx.Err()
	case reply := <-done:
		return reply.status, reply.err
	}
}
