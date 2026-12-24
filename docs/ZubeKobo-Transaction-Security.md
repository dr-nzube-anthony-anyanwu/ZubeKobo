# ZubeKobo | Transaction approval and Security Centre

Engineering specification • 24 December 2026 • Simulated NGN accounts

## Release goal

A customer can sign in, receive a transfer and review their account without approving a debit. Every customer-initiated movement of funds requires fresh approval of the exact action. A person holding an unlocked session cannot enrol a new approval method using that session alone. A valid PIN never increases a KYC limit.

Start with phases 1–3 in one release. Release later phases only when their dependencies work. The names below describe responsibilities. Map them to the current branch. Preserve the registered customer ledger, existing review and confirmation flow, ten-digit account-number work, saved recipients, Go bill provider, Command permissions, isolated Try demo and teaching lab. Keep customer credentials out of demo and lab routes. Use invented credentials throughout this simulation.

## 1 • Create a six-digit transaction PIN

Offer setup after account verification and before the first protected action. Allow “Later” for dashboard access. Existing customers start with PIN unset unless an established secure credential already exists. Never prefill a default. Ask for fresh login verification and any enrolled second factor before first setup. Require proof through an existing verified channel for an established customer. Protect setup from concurrent requests and prevent overwriting an existing PIN via enrolment.

Show “Create your transaction PIN”, “Choose six digits you don’t use for real banking”, and “Confirm your PIN”. Use one accessible masked field with numeric keyboard, six visual positions, backspace, keyboard support and a labelled Continue button. Preserve leading zeros. Compare confirmation locally, transmit only the selected PIN over HTTPS, clear immediately after submission or cancellation. Keep it out of URLs, persistent client state, analytics, session recordings, error reports and logs. Reject common sequences and repeated digits on the server. A PIN is distinct from the login password. Two knowledge secrets alone do not constitute MFA.

Spring Boot owns verification. Use a maintained Argon2id implementation with random per-record salt and a separately managed, versioned pepper through an established peppering scheme. Start at OWASP's 19 MiB, two iterations, parallelism one or stronger and benchmark under the project's memory limits. Bound simultaneous expensive computations. Six digits are easy to guess offline. Keep the pepper outside PostgreSQL, source and client builds. Fail closed if unavailable. Plan supervised resets for compromised pepper versions. Never store recoverable PINs. No PIN, verifier, OTP, KYC image or authentication payload goes to Go, Python, OpenRouter, support, exports or Command.

## 2 • Enforce approval at the point of execution

| Action | Policy and review details |
|---|---|
| Send, repeat transfer, QR or saved recipient | Resolve the destination again. Show name, number, amount, fee and total. |
| Electricity, airtime, data, television or other supported bill | Show provider, validated meter or subscriber, plan, amount and total. |
| Fund, withdraw or lock savings | Show direction, pot, amount, restrictions, maturity and any penalty. |
| Accept a loan or repay manually | Show principal or repayment, terms version, charges, total due and dates. |
| Create or amend automatic savings or repayment | Approve the exact mandate, including payee, maximum, frequency, start and end. Show how to revoke it. |
| Save or change trusted beneficiary, raise limits or enrol another method | Require dedicated approval of that change. Never let it authorize a debit. |
| Balance, receipts, history, eligibility, ordinary incoming credits | No transaction PIN. Keep normal session, ownership and privacy checks. |

Apply the policy to implemented features now. Treat future rows as release conditions. Account numbers, QR codes and saved beneficiaries identify a destination only. Never treat a PIN as evidence of KYC. Preserve current eligibility rules, including Tier 1 for sending where applicable.

### Customer journey

1. Enter ₦25,000 and select a recipient. Spring resolves the account and prepares a review. With a zero fee show “Send ₦25,000.00 to Chinedu O. • ending 1930” and “Total debit ₦25,000.00”. Use actual resolved data in the app.
2. Offer “Confirm with PIN”, “Use passkey” when enrolled, “Forgot PIN?” and Cancel. If details change, discard approval and show a fresh review. Never auto-submit after a biometric cancellation.
3. While processing, prevent duplicate taps. If status is uncertain, say “Checking your payment. Please don’t send again.” Recover the original result by reference. Show a receipt only after confirmed success.

### Server contract

Extend existing review/confirm endpoints. The following are contract examples, not mandatory routes.

- Prepare returns an opaque intent ID, expiry, authoritative display details, allowed methods and any additional challenge required. Persist an immutable snapshot with owner, current session binding, source wallet, resolved destination, operation, integer kobo, NGN, fees, terms or mandate version, credential version and risk decision. Suggested expiry is two minutes using server time.
- Confirm accepts intent ID, an idempotency key and exactly one allowed proof, plus any mandatory additional factor. Never accept a client-supplied approval flag, updated financial fields or user identity. Authenticate each call. Apply CSRF protection for cookie sessions and validate ownership before returning any result.
- Verify fresh proof against this intent. Check status, expiry, session, current credential version, recipient, account restrictions, balance, tier, cumulative limits and risk again at execution. Any material change requires a fresh review. Enforce in the shared business service across old APIs, alternate clients and internal entry points. No generic “PIN verified for five minutes” flag.
- Use database locking or conditional updates to consume approval once and commit local balanced ledger entries, unique execution reference and receipt together. Concurrent submissions under different keys still execute at most once per intent. Scope retry keys by customer and operation. Same key and same request returns its existing status. Changed payload with the same key is a conflict. A retry cannot execute a new payment. Never persist the PIN in an idempotency record.
- For asynchronous bills, atomically reserve funds and persist the approved order and durable dispatch record. Go receives only the fixed order with a stable provider reference over the existing authenticated service channel. Handle duplicates, timeouts and late callbacks. Reconcile unknown results before retry, settlement or release. Settle or reverse once. Do not hold a database lock during network calls.
- Scheduled jobs may act only under an active matching mandate. Check caps, dates, revocation, current limits and freeze before each run. Deduplicate each occurrence. Without mandate support, keep automatic execution disabled. Keep system reversals and incoming credits under separate internal permissions.
- Return stable outcomes such as PIN_SETUP_REQUIRED, INVALID_PIN, TEMPORARILY_LOCKED, REVIEW_EXPIRED, STEP_UP_REQUIRED, FROZEN and PROCESSING. No stack traces or secret values.

## 3 • Failed attempts and recovery

Use shared, durable account counters with additional session, device and network throttles. PostgreSQL suffices initially. Atomically record failures even when payment processing rolls back. Prevent parallel attempts from evading limits. Limit setup, recovery, OTP issuance and verification separately.

Proposed defaults for the simulation are a warning on failure three and a 15-minute approval lock on failure five within 15 minutes. Invalidate open challenges, alert the customer and show when they can retry. Lock covers all ordinary payment methods. Changing browser or switching to passkey cannot bypass it. Repeated lockouts require independent verification. Preserve access to recovery, emergency freeze, history and incoming funds. Test with a controlled clock.

- **Change PIN** requires recent reauthentication and the old PIN. Verify any required additional factor.
- **Forgot PIN** requires fresh login verification and independent proof through a previously established method. Prefer an enrolled passkey. If using a verified-channel code, generate securely, store a protected verifier, expire within five minutes, cap guesses and sends, invalidate on replacement or use, and bind to customer and reset purpose. Avoid revealing whether an account exists. A newly edited contact cannot approve recovery. Never accept the same email recovery event as two independent proofs.
- If no safe recovery method exists, block reset and offer a recovery review. Command can review events but cannot choose, see or bypass a customer PIN. No public test OTP or production debug shortcut.
- On reset increment credential version, revoke existing sessions and unused approvals, require fresh sign-in and notify the prior verified channel. Retain fraud restrictions. Review registered devices and apply a temporary restriction when indicated. Never continue the pending payment automatically.

## 4–7 • Security Centre and device approval

4. **Profile → Security Centre.** Show PIN status, change/reset, login password, MFA, passkeys, sessions, security activity, alerts, tier limits and Freeze outgoing payments. Show only implemented controls. Make mandatory security alerts non-optional. Changes to factors require fresh independent verification, notification and an audit record. Keep login MFA separate from transaction approval.
5. **WebAuthn.** Use a maintained server library, HTTPS, fixed permitted origins and configured relying party ID. After reauthentication and PIN approval, register a credential with required user verification. Bind a short-lived random single-use server challenge to the user, session, purpose and exact intent. Verify challenge, origin, RP ID, credential ownership, signature, user presence and verification flags server-side. Reject expired, revoked and replayed proofs. Store credential ID, public key, display label and relevant metadata. A synced passkey may be available on several devices. Allow revocation. The OS may use fingerprint, face or device PIN. Label the web option “Use passkey”. Never collect biometric templates or reuse KYC selfies. PIN fallback is allowed only if current policy permits it.
6. **Sessions and trusted devices.** List last activity and approximate device labels. Provide revoke and sign out everywhere. Invalidate associated pending approvals. Distinguish session revocation from passkey deletion. A familiar device never skips payment authorization.
7. **Freeze and alerts.** Make emergency freeze accessible from a signed-in session even during PIN lockout. Require fresh independent verification to unfreeze. Block outgoing payments, new obligations and scheduled debits. Reconcile already dispatched payments without promising cancellation. Allow incoming credits and corrective reversals. Alert on freeze, unfreeze, recovery, new methods and suspicious attempts. Record actor, event, time, outcome and opaque correlation ID. Restrict staff views and mask identifiers.

## 8 • ZubeKobo Shield

Begin with explainable rules in shadow mode using synthetic events. Compare recent amounts, unfamiliar device, new beneficiary, velocity, failures and recent recovery. Example fixture: usual payments ₦2,000–₦15,000 followed by ₦450,000 to a new recipient on an unfamiliar device. Test within a permitted tier separately from a hard limit failure. Record reason codes and measure false alarms before enforcement.

Once enabled, require an independent factor for elevated risk or hold for review if unavailable. Reusing the same PIN twice is insufficient. Hard limits always win. Spring enforces decisions. If required risk checks are unavailable, hold the operation. Optional later Python anomaly scoring receives minimized features only and cannot authorize, post or reverse a payment. No LLM dependency in this path.

## 9 • React Native

Reuse the same prepare, confirm and status contracts. Prefer native passkeys with verified app-domain association. Alternatively use platform-protected signing keys with user verification for each signature and a reviewed server verification library. A local biometric success boolean cannot approve a payment. Test on physical devices including cancellation, missing sensor, changed enrolment, lost device, revoked credential and supported fallback. If mobile code is absent, document contracts and defer native work.

## Data, migration and release

Extend existing records where possible. Model one PIN credential per customer, versioned security state, per-intent approval state, recovery attempts, multiple public credentials, sessions and restricted audit events. Use foreign keys, unique execution constraints, expiry cleanup and least-privilege access. Avoid duplicating financial records. Define retention for each event class.

Use additive migrations and a disposable PostgreSQL upgrade fixture. Compare balances, ledger totals, account numbers, beneficiaries, KYC, loans and savings before and after. Rehearse twice. Deploy compatible readers before enforcing approval. Retire unguarded write paths together. On rollback disable outgoing writes if the previous backend lacks enforcement. Preserve financial history and reconcile in-flight orders before reopening.

## Verification references

- [OWASP transaction authorization](https://cheatsheetseries.owasp.org/cheatsheets/Transaction_Authorization_Cheat_Sheet.html)
- [OWASP password storage](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html)
- [OWASP recovery](https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html)
- [W3C WebAuthn](https://www.w3.org/TR/webauthn-3/)
- [Android biometric authentication](https://developer.android.com/identity/sign-in/biometric-auth)
