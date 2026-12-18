# Internal payment simulator · v1

**M3.1 · Local library contract · Synthetic NGN only**

[Requirements](../docs/02-SRS.md) · [Service design](../docs/06-Contracts.md) · [Tests](../services/pay/internal/provider/provider_test.go)

## Implemented boundary

The Go Provider interface accepts Submit and Lookup calls with a context and a stable reference. No route is exposed. The caller supplies a trusted scenario in isolated tests. Future service authentication must verify the caller and scenario before either operation. The browser cannot assign outcomes.

- Reference is a case-sensitive ASCII identifier of 1–64 letters, digits, underscores or hyphens. Java will assign it once per provider instruction.
- A new request requires a lowercase canonical nonzero UUID payment ID, integer amount of 1–100,000,000 kobo, NGN and one scenario below. A retry keeps the original values.
- Submit binds a reference to the exact typed request. Identical submissions and lookups return the current status. Any changed field on an existing reference returns ErrConflict and leaves the original record intact.
- The simulator has a fixed maximum number of unique references. New claims beyond it return ErrCapacity. Existing decisions remain available. No eviction or sleeping workers are required.
- Delays are measured from first acceptance using an injected clock. At five seconds the final result is observable. Replays never restart the delay. An observed final result remains final.

| Scenario | At acceptance | At three seconds | At five seconds |
|---|---|---|---|
| IMMEDIATE_SUCCESS | SUCCESS | SUCCESS | SUCCESS |
| IMMEDIATE_FAILURE | FAILED | FAILED | FAILED |
| DELAYED_SUCCESS | PENDING | PENDING | SUCCESS |
| DELAYED_FAILURE | PENDING | PENDING | FAILED |

Five seconds is a local test fixture chosen to cross the three-second N04 deadline. No actual network delay is simulated here.

## Transport mapping for later implementation

The planned authenticated route is PUT or GET /internal/v1/payments/{providerRef}. The API design uses paymentId, amountKobo, currency and scenario. Keep request authentication separate from the stable business identity so a fresh signature on a retry does not change the claim.

| Go result | Planned HTTP handling | Java responsibility |
|---|---|---|
| SUCCESS | 200 with status | Consume the hold and post once after verification |
| FAILED | 200 with status | Release once after verified definitive failure |
| PENDING | 200 with status | Keep the hold and poll the original reference |
| ErrMissing | 404 | Preserve uncertainty. A missing reference cannot prove failure |
| ErrConflict | 409 | Investigate the mismatch without redirecting funds |
| ErrInvalid | 400 | Correct invalid input without fabricating a decision |
| ErrCapacity | 503 | Back off. Preserve all existing decisions |
| Cancelled context, deadline or lost reply | No final decision inferred | Keep the hold and recover using the same reference |

## Limits and next acceptance test

The current map lasts for one process. No HTTP handler, service authentication, durable storage, network timeout, Java hold or ledger posting exists in this package. Before integration, restart the provider after accepting a delayed command and discarding its reply. The restored reference must retain its original payload, first acceptance time and any terminal outcome. A changed payload must still conflict. The full [T05 and T09 checks](../docs/09-Testing.md) require Java and PostgreSQL evidence.
