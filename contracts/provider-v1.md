# Internal payment simulator · v1

**M3.8 contract, served for real from phase D (23 December 2026) · Synthetic NGN only**

[Requirements](../docs/02-SRS.md) · [Service design](../docs/06-Contracts.md) · [Tests](../services/pay/internal/provider/provider_test.go)

## Implemented boundary

The Go Provider interface accepts Submit and Lookup calls with a context and a stable reference. The [handler](../services/pay/internal/paymenthttp) is served by [`cmd/pay`](../services/pay/cmd/pay/main.go) on loopback since phase D, see [Local service](#local-service--phase-d). Only Java may sign a scenario assigned by Lab provisioning. The browser cannot assign outcomes.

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

## Signed request contract

Use TLS and exactly `/internal/v1/payments/{providerRef}` without query parameters or escaped paths. GET has an empty body. PUT requires one `Content-Type: application/json` and one JSON object containing exactly paymentId, amountKobo, currency and scenario. Field names are case-sensitive. Reject duplicate keys, unknown fields, trailing values and content encodings. The body limit is 16 KiB.

Supply each of these headers exactly once.

| Header | Value |
|---|---|
| X-Timestamp | 13 decimal Unix milliseconds, no future timestamps |
| X-Deadline | 13 decimal Unix milliseconds, strictly after now and at most 3 seconds after X-Timestamp |
| X-Nonce | 16 fresh random bytes encoded as 32 lowercase hex digits |
| X-Trace-Id | Same character and length rules as the reference |
| X-Signature | Hex HMAC-SHA256 using a dedicated random 32-byte Java-to-Go key |

Sign the following ASCII lines in order using LF separators and no final newline. Replace placeholders with their exact values. Hash the original body bytes, including whitespace. GET hashes zero bytes.

```text
pay-v1
{uppercase method}
{literal path}
{X-Timestamp}
{X-Deadline}
{X-Nonce}
{X-Trace-Id}
{lowercase hex SHA-256 of body}
```

The handler claims each verified nonce once for 60 seconds, even on malformed JSON. It holds up to 4,096 live nonces and returns 503 when full. Replay protection is local to one handler. Use a fresh test key per handler. Before network use, share replay state across replicas and restarts or rotate the key when state is lost. Retries need a new signed envelope and the original reference and payment.

Authentication failures return 401. Malformed requests return 400, unsupported methods 405, excessive bodies 413 and unsupported media types 415. Responses use no-store. Verified calls propagate the trace and remaining deadline. Successful replies contain only a status field, for example `{"status":"PENDING"}`. Errors omit internal details.

## Java signing fixture

[ProviderSigner](../services/core/src/main/java/ng/zubekobo/core/ProviderSigner.java) constructs PUT and GET requests with fixed relative paths. It generates a fresh nonce and a three-second deadline for each attempt. The caller supplies the stable reference, trace and trusted scenario. Send the returned body as UTF-8 without reformatting. The signer has no host configuration, network access or ledger privileges.

The [interop test](../services/pay/internal/paymenthttp/java_test.go) gives Java a one-run key through standard input and parses its HTTP messages from a private pipe. It checks an altered scenario, first acceptance, replay, fresh retry, changed amount and lookup after five simulated seconds. TLS metadata is simulated. No keys or signed messages belong in logs or saved fixtures.

## Java reply handling

[ProviderClient](../services/core/src/main/java/ng/zubekobo/core/ProviderClient.java) signs one attempt and returns the original reference with an outcome. A test stub supplies the reply. The transport must return a future immediately and report I/O failures through it. The client waits only for the remaining signed budget, at most three seconds. Cancelling the wait cannot undo work at the provider.

| Reply received before the deadline | Java outcome | Required follow-up |
|---|---|---|
| Matching trace, 200, application/json, sole status SUCCESS or FAILED | SUCCESS or FAILED | Allow later verified settlement logic to evaluate the decision once |
| Same checks with status PENDING | PENDING | Keep the hold and poll the same reference |
| Matching trace, 409 | CONFLICT | Keep the hold and investigate the reference binding |
| Any other result, including 404, 503, missing or mismatched trace, expired deadline, cancellation or lost reply | UNKNOWN | Keep the hold and resolve against the original reference |

The status must be an exact uppercase string. Duplicate keys, extra fields, trailing JSON and bodies over 16 KiB yield UNKNOWN. No outcome triggers an automatic retry or ledger write here. A subsequent explicit lookup signs a GET with a fresh nonce. Future transport must authenticate the peer, enforce the byte limit while reading, reject ambiguous headers and refuse redirects. A matching trace alone cannot authenticate a response.

## Reservation recovery

The [Java recovery worker](../services/core/src/postgres/java/ng/zubekobo/core/ProviderRecovery.java) operates on a committed reservation with an active hold and a payment.reserved event. It requires an active session and proof. Only the internal fixture supplies a trusted scenario. Nothing polls automatically.

1. Under a payment lock, record a five-second claim and a fresh trace. Commit before calling the stub. Only the first attempt may use PUT. The provider reference and kobo come from PostgreSQL.
2. Treat a committed attempt as UNKNOWN for financial purposes until settlement. A crash before delivery can therefore leave a payment needing investigation. Never issue another PUT to repair a missing reply.
3. A repeated dispatch or a lookup during an unanswered live claim makes no provider call. After expiry, or after UNKNOWN or PENDING is recorded, an explicit lookup may claim a GET on the same reference.
4. Lock again to append an observation only for the latest unexpired claim. Ignore stale replies. SUCCESS and FAILED stop polling and await settlement. CONFLICT stops polling for investigation. No observation moves funds or releases the hold in M3.8.

## Bounded dispatch

Each handler admits four active provider calls across GET and PUT combined. Authentication and validation run first. A fifth valid request receives 503 immediately without entering a queue or calling the provider. The verified nonce is consumed even on overload. Retry with a new signed envelope and the original reference.

Cancellation or deadline expiry stops the handler waiting for a result. If a response is still possible, it returns 503 with no financial decision. A worker already inside the provider retains its slot until it exits. A late durable write can still complete. Recover by looking up the original reference. A worker panic also returns 503 without exposing details.

| Go result | Handler response | Java responsibility |
|---|---|---|
| SUCCESS | 200 with status | Consume the hold and post once after verification |
| FAILED | 200 with status | Release once after verified definitive failure |
| PENDING | 200 with status | Keep the hold and poll the original reference |
| ErrMissing | 404 | Preserve uncertainty. A missing reference cannot prove failure |
| ErrConflict | 409 | Investigate the mismatch without redirecting funds |
| ErrInvalid | 400 | Correct invalid input without fabricating a decision |
| ErrCapacity | 503 | Back off. Preserve all existing decisions |
| ErrStorage | 503 | Keep the hold. Recover the original state before retrying |
| Overload, cancellation, deadline or worker failure | 503 if deliverable | Keep the hold and recover using the same reference |
| Lost reply | No final decision inferred | Keep the hold and recover using the same reference |

## Local restart contract

`New` stays in memory. For a fresh synthetic run use `Create(path, clock, capacity)` with a trusted local path in a private directory. Stop the owner or call `Close` before using `Open` with the same path and capacity. Exactly one simulator may own a file at a time. The caller enforces this constraint. Never derive a path from a request.

The simulator appends and syncs each acceptance and any later terminal change before returning the result. Each reference uses at most two records. Restart restores the exact request, UTC acceptance time, capacity usage and observed status. The delayed decision is due five seconds after acceptance even if the reply was lost.

Missing state, incomplete lines, invalid checksums and invalid transitions prevent recovery. A write or sync failure blocks further operations on that instance. Preserve the file and investigate. Never create an empty replacement to resolve an outstanding payment. Checksums cannot detect removal of whole trailing records or trusted-file replacement. This local fixture assumes intact storage and one writer.

[Restart tests](../services/pay/internal/provider/journal_test.go) cover process exit and payment replay. [Handler tests](../services/pay/internal/paymenthttp/handler_test.go) use an independent synthetic signer and simulated TLS metadata. Full [T05 and T09](../docs/09-Testing.md) require Java and PostgreSQL evidence.

## Local service · phase D

[`service.Run`](../services/pay/internal/service/service.go) serves the handler on `https://127.0.0.1:8090` with TLS 1.3 only. `pay -init -secrets DIR` creates, once and never overwriting, a 32-byte signing key (`signing.key`, base64) and a self-signed P-256 certificate for 127.0.0.1 (`tls-cert.pem`, `tls-key.pem`). Java trusts only that certificate ([HttpProviderTransport](../services/core/src/postgres/java/ng/zubekobo/core/HttpProviderTransport.java)), refuses redirects and reads at most 16 KiB. The journal is `provider.journal` in the state directory. The service binds the port **before** opening the journal, so a second instance fails to bind and never becomes a second writer. Non-loopback addresses are refused. [Service tests](../services/pay/internal/service/service_test.go) cover pinned TLS, an unpinned client refused, a wrong key, the single-instance rule, restart recovery of a decision and refusal to replace keys. `scripts/Start-Pay.ps1` builds and runs it locally with keys under the ignored `infra/.secrets/pay` and state under the ignored `infra/.pay-state`.

The Java [bill worker](../services/core/src/postgres/java/ng/zubekobo/core/BillProcessor.java) follows the recovery rules above on the registered ledger: one PUT per bill ever, later GETs under a five-second lease, observations only from the current lease, settlement only after SUCCESS and release only after FAILED, both exactly once in PostgreSQL. PENDING, UNKNOWN, CONFLICT, 404 and transport failures keep the hold.
