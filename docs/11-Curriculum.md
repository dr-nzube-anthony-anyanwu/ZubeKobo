# ZubeKobo | Java and Go learning plan

**11 / 12 · Design v1.0 · 17 December 2026 · Simulation only**

## Learn Java through the ledger

Use two focused study sessions and one build session per unit. Begin by predicting an outcome. Type the key function yourself, ask Codex to critique it and finish by explaining a test without looking at the implementation.

### J1 · Money and types · M1

Build a Money record holding long kobo. Understand constructors, immutability, equality and checked addition. Parse a decimal input string exactly at the boundary. Reject extra fractional digits, negative values and overflow.

**Exercise.** Convert ₦19.05 to 1,905 kobo. Show why multiplying a binary floating-point value by 100 can be unsafe. Write tests for ₦0.01, ₦1.001 and the maximum transfer.

### J2 · Objects and interfaces · M1

Model an account, a transfer command and an immutable receipt. Introduce a repository interface with a test double. Use exceptions for invalid commands and explicit results for business declines.

**Exercise.** Start with ₦100,000 and send ₦20,000. Change the sender to an inactive account. Explain which rule should stop the operation and why the balance stays unchanged.

### J3 · Spring and HTTP · M2

Map a request DTO to a domain command. Use constructor injection and a controller advice exception mapper. Separate authentication from ownership. Inspect a request from controller through service to repository in the VS Code debugger.

**Exercise.** Add an invalid currency test. Explain why a valid login does not authorize access to another customer’s receipt.

### J4 · Transactions and locks · M2

Run the money tests against PostgreSQL. Trace the transaction boundary, unique key insert and ordered row locks. Inject failure before the credit. Compare rollback to a separate compensating payment.

**Checkpoint.** Draw both possible T09 winners. Implement the test with independent connections and explain why a Java synchronized block cannot protect two servers.

## Learn Go through payment failures

### G1 · Structs, errors and interfaces · M3

Create a PaymentRequest and a Provider interface with submit and lookup methods. Use explicit errors for transport failure. Represent SUCCESS, FAILED and PENDING as distinct states. Write table-driven tests.

**Exercise.** Explain the difference between an HTTP timeout and a confirmed provider refusal. Return the original reference on retry.

### G2 · HTTP, context and cancellation · M3

Implement the Go handler with strict JSON validation. Pass request context into outbound work. Use a test HTTP server that delays its response. Ensure cancellation releases resources while the financial state remains recoverable.

**Exercise.** Make the simulator finish after the Java deadline. Retrieve its outcome with a fresh lookup and show that customer funds moved once.

### G3 · Goroutines and backpressure · M3

Process a local batch of 100 status lookups with at most four active workers. Use channels for jobs and results. Give one owner responsibility for closing each channel. Propagate cancellation to blocked workers.

**Exercise.** Measure peak concurrency. Run go test -race ./... from the Go module when the toolchain supports it. Cancel halfway and check that every worker exits. Explain why creating unlimited goroutines is risky.

### G4 · Cross-language capstone · M4–M6

Trace one payment from the TypeScript view to Java, Python, Go and back to the ledger. Break the provider response in the local simulator. Find its trace, explain the reservation and show the final outcome. Compare a model explanation with the template.

### P1 exercise · Who owns the money?

Draw one customer with two logins and one wallet. Cross out one login. Explain why a Java authorization check should fail for that session while the other still reads the original balance. Trace a pending bill after logout. Which service owns the hold and which service looks up the provider reference? Why does registering first confer no staff access?

### How to use Codex as a tutor

Prompt “Give me one failing test for this unit. Explain the failing assertion, then let me implement the method. Review my attempt for correctness, security and idiomatic style. Finish with one interview question.”

Score each unit from 0 to 3. Zero means unfamiliar, one means able to follow, two means able to implement with hints and three means able to implement and explain independently. Repeat any unit below two.

[Project index and coding instructions](../AGENTS.md)
