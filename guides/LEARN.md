# Read the code like a story

Begin at examples/java-lab/src. The package folders main/java/ng/zubekobo/lab hold Java code. The folders tell the editor where each class belongs. The tutorial below follows one click.

1. **main/resources/lab/index.html** draws the form and two account cards. Its button submits a form. **style.css** controls spacing and the narrow layout.
2. **app.js** sends the typed naira amount and a new random request ID. Think of the ID as a ticket number. Clicking Replay reuses the ticket and amount. A new Send means a new payment even when the amount is identical.
3. **Lab.java** starts a local HTTP server. POST /start issues a temporary session. POST /send checks the session and request ID. These teaching routes are separate from the Spring /api/v1 JSON contract. No cross-origin requests are accepted.
4. **Money.java** turns 19.05 into 1,905 whole kobo. Reading the original text as BigDecimal avoids rounding through a binary floating-point value. A record is a compact Java type with named values. Try 19.055 and explain why it fails.
5. **Ledger.java** stores each decision once in a map. A UUID is the lookup key. The synchronized method makes a second caller wait while the first checks and records a transfer. It protects one object in this process. It cannot lock a second server.
6. **snapshot()** starts from opening balances and applies paired movements from posted receipts. A decline carries the attempted values but never enters the posted list. Adding a debit and a credit gives zero. The total customer funds stay at 13,000,000 kobo.
7. **test/java/ng/zubekobo/lab/LedgerTest.java** makes two workers attempt ₦70,000 simultaneously. Predict each possible winner. **HttpTest.java** checks the same local server using a temporary port.
8. **scripts/Build.java** invokes the JDK compiler, writes generated classes to build/lab-classes and starts tests or the server. **scripts/Guard.java** is a limited secret-pattern check. **.github/workflows/java.yml** is a proposed CI job, unverified on GitHub.

## Exact-balance regression

Open LedgerTest.java. Find the fresh Ledger named exact. Check why its second transfer of one kobo must decline and leave the first snapshot unchanged. Run `java scripts/Build.java test`. In your own words explain why an exact balance payment is accepted.

## Persistent sessions in the Spring core

Open services/core/src/postgres/java/ng/zubekobo/core. SessionApi handles the cookie, request origin and HTTP results. SessionStore receives a JdbcTemplate through its constructor. This Spring helper binds values to SQL parameters. PostgreSQL decides the current time and stores the digest, never the original session credential.

Read reset from top to bottom. A transaction groups the revocation and new wallet setup into one database commit. If setup fails, revocation rolls back too. Two resets can reach the same row. The second update waits, rechecks its active-session condition and finds no eligible row after the first commits. See onlyOneConcurrentResetCommits in SessionTests.

## Follow a persistent transfer

Start at SessionApi.transfer, then read TransferInput and TransferStore.post under services/core/src/postgres/java/ng/zubekobo/core. A TransactionTemplate runs the entire payment decision inside a single database transaction. A unique insert gives exactly one worker the right to process a request key. A concurrent retry waits for that decision and loads its saved result.

Two different keys can still spend the same balance. PostgreSQL locks the affected accounts in the same order for every worker. Under READ COMMITTED the separate balance query sees payments that finished while this worker waited. Predict the second result when two transfers of ₦70,000 race for ₦100,000. Check TransferTests for the two-connection experiment.

## Migration lesson

M2 preserved these examples as regression fixtures. The persistent wallet uses PostgreSQL constraints, ordered account locks, durable command records and balanced journal entries inside Spring transactions. The local lesson is now separate from the Spring build. Never reuse its in-memory session scheme as public authentication.

## First Go lesson · M3.1

Open services/pay/internal/provider/provider_test.go and start with TestDecisions. Each row provides a scenario and two expected statuses. The test passes a function that returns a controlled time. Changing the time in the test avoids waiting five real seconds.

In provider.go the Provider interface describes two operations. Simulator implements them by providing both methods. A map remembers the first request for each reference. The mutex lets only one caller inspect or update the map at a time. The deferred unlock runs when the function returns, including on error.

A returned error means the caller lacks a usable decision. Only an explicit FAILED status represents a definitive provider failure. Predict what a delayed success returns at three seconds and at five seconds, then run `go test -v ./...` in services/pay. Explain why retrying after three seconds must preserve the original start time.
