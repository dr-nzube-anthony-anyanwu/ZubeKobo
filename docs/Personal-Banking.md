# ZubeKobo | Personal banking expansion

Product change request • 18 December 2026 • Dr. Anthony Nzubechukwu Anyanwu

Place this file in docs/ in the working repository. Keep existing files. This proposal extends the M3.7 handoff in README.md and docs/implementation.md. Check the actual branch before editing. Everything below the baseline is planned. All funds, identities, meter records, billers, loan decisions and tokens are synthetic.

## Baseline and immediate decision

The documented Spring Boot and PostgreSQL wallet on port 8080 stores records scoped to a temporary session. The separate teaching lab on 8068 remains useful. Ada and Emeka are reproducible fixtures. Preserve their regression tests and move that experience behind an explicit Try demo action. No sample user should appear as the signed-in customer.

M3.7 passed reservation checks against disposable PostgreSQL. The handoff reports 37 passing PostgreSQL-profile tests, not release certification. V4 was not applied to the persistent volume. Follow guides/POSTGRES.md recovery before any persistent upgrade. Leave that volume untouched for the next test. Provider settlement and the public release remain unverified.

## What visitors should see

1. **Welcome.** “Send money, pay bills and save toward a goal.” Offer Create account, Log in and a quieter Try demo. Keep “Simulation only • No real money” visible. Returning authenticated users go to their own dashboard.
2. **Create account.** Choose a fictional display name, unique sandbox username and unique password. No BVN, NIN, real phone, card, address or reused banking PIN. Confirm password and simulation acknowledgement. Use a server-generated non-bank identifier such as ZK-… for the wallet. Provision exactly one opening grant per new identity in the same transaction. A repeated signup must never credit the same wallet twice.
3. **Dashboard.** Greet the chosen display name. Show available balance, hide/show control, wallet reference, pending funds and quick actions. Below, show savings progress, loan outstanding and next due date, latest bill and activity. Empty states should lead to a real action. Hide unfinished features until usable.
4. **Navigation.** Desktop sidebar and mobile Home, Pay, Save, Loans, More. Include activity, account security and sign out. Use sentence case, naira with two decimals, keyboard navigation and readable status text. Test at 360, 768 and 1440 px.
5. **Sign out and return.** Expire login access only. Preserve wallet, receipts, balances, savings and loans. Try demo creates a separate temporary world. Reset demo never affects a registered wallet. Keep developer tools and replay controls under How it works.

## Proposed delivery order

### M3.8 and remaining provider work • protect the existing foundation

Reproduce a lost reply after a committed hold. Persist UNKNOWN, keep funds unavailable and recover by the same provider reference. Missing, pending and timeout responses are inconclusive. Test repeated confirmations and restart. Never create a second dispatch or release on timeout alone. Preserve the disabled listener. Complete remaining provider gates before enabling bill settlement. Identity design can proceed alongside this work.

### P1 • ownership and authentication

First map every foreign key, cleanup rule, query, cursor, outbox consumer and authorization check using session_id. Record a decision before writing migrations. A user is a durable identity. A login session is a temporary credential. A wallet belongs to a durable owner or a disposable demo scope. A user may have several sessions. Expiration of one must never delete account data.

- Use separate namespaces and cleanup paths for registered users and demo worlds. Prohibit demo-to-registered transfers. Never promote sample data into an account. Existing fixtures may expire using the old path only after proving isolation.
- Candidate entities are user, credential, login_session, wallet_owner and wallet. Enforce unique normalized username, unique wallet reference, one primary wallet per owner and currency, and a unique opening grant. Ensure recipient references resolve only within allowed scope. Return only the minimum confirmation name. Avoid a browsable directory.
- Use Spring Security and established password encoders such as Argon2id. Rate-limit login, registration, lookup and confirmation. Use generic authentication failures, server-managed sessions, session rotation at login, logout revocation, HttpOnly cookies, appropriate SameSite and CSRF protection. Use Secure cookies over HTTPS in deployment. Keep any local exceptions explicitly loopback-only. Never log secrets or session tokens.
- Derive the acting user from the authenticated server context. Authorize every object, including exports and history. Bind confirmation to recipient, amount, currency and expiry. Keep idempotency durable across logins. Reuse with different details must conflict. Prevent login recovery from bypassing authentication. No fake reset links.
- Add forward migrations only after inspecting the branch. Test upgrades from the actual previous schema plus clean builds. Never rewrite applied Flyway files. Do not run migrations on persistent data without an approved recovery plan.

**Exit tests.** Register two users, restart Java and sign back in. Each receives one opening credit. Test two simultaneous signups for the same normalized username. Rotate sessions, log out, test an old cookie, reset a demo and run expiry cleanup. Both durable wallets survive. Cross-user object reads and writes fail. Tampering with a sender ID cannot change the debit source.

### P2 • personal wallet and transfers

Keep the existing working UI as reference. Use the authenticated wallet for source, accept a sandbox wallet reference or saved beneficiary, resolve the display name, review amount and fee, confirm once and issue a receipt. Show both sides in the correct owners’ activity. Add filtering, statements and safe retry. Preserve Java’s ordered locks, holds, command claims, immutable entries and reconciliation. The browser never computes an authoritative balance.

Separate wallet totals from entries that a user may inspect. Never disclose the recipient’s other balances or journal counterparties. The paired Ada/Emeka explanation belongs only in the controlled demo.

### P3 • savings goals

Create a goal with name, target, optional target date and flexible withdrawals. Move funds from spendable wallet into a dedicated savings subaccount. Show progress, remaining amount, deposit history and withdrawals. When the target is met, celebrate without automatically spending or withdrawing. Close only an empty goal. Defer automated schedules and interest.

**Test.** Save ₦20,000 toward ₦100,000 from a ₦100,000 wallet. Available becomes ₦80,000, saved becomes ₦20,000 and progress becomes 20%. Withdraw ₦5,000 and expect ₦85,000 available and ₦15,000 saved. Race a deposit against a transfer. Never spend the same kobo twice. A duplicate instruction produces one movement.

### P4 • bill payments

Start with prepaid electricity. Choose a fictional distributor and sample meter from a safe catalogue. Validate against synthetic records, display the fictional customer, amount and fee, review, authorize and track the payment. Use Go for provider simulation and Java for reservations and posting. Show pending, successful and failed states. A successful receipt displays a clearly unusable token such as DEMO-POWER-0001. Reopen it from history without paying again.

**Test.** Debit exactly once after confirmed success. On definite failure release the hold once. After timeout retain the hold, show pending and recover by original reference. No token before success. A repeated callback cannot mint another token. Later adapters can support airtime, data and television.

### P5 • loan simulation

Offer a fictional quote, principal, fee, total repayment, installment schedule and due dates before explicit acceptance. Simulate an ineligible case with a clear reason. Keep one outstanding loan per customer in the first version. No real eligibility checks, bureau calls, collections or AI approval.

For the first fixture propose a fee-free ₦30,000 loan with three ₦10,000 installments. Credit the wallet once against a designated loan receivable account. Apply repayments against the outstanding principal in the same atomic transaction as the wallet debit. Use integer kobo and put any rounding remainder in the last installment. Store the accepted schedule. Use Africa/Lagos for due dates and an injectable clock for tests.

Show amount received, paid so far, outstanding amount, next due, due date, repayment history and a Pay now action. Derive overdue from unpaid due items. Permit partial and early repayment, allocate oldest first, reject overpayment and insufficient funds. A missed due date never triggers an unauthorized debit. Close only at zero. No fees or penalties in this fixture.

**Test.** Concurrent acceptance yields one disbursement. A ₦10,000 repayment leaves ₦20,000 owed. Replaying the same payment leaves that amount unchanged. Before and after logout, the same schedule and receipts remain visible. Test month-end dates and a late partial payment.

## One demonstration connecting all three modules

The following sequence uses a registered sandbox user, one proposed ₦100,000 opening grant and zero fees. It requires P1–P5. Do not present these outcomes as implemented today.

| Event | Available | Savings | Debt |
|---|---:|---:|---:|
| Register | ₦100,000 | ₦0 | ₦0 |
| Save for a laptop | ₦80,000 | ₦20,000 | ₦0 |
| Pay electricity | ₦75,000 | ₦20,000 | ₦0 |
| Accept simulated loan | ₦105,000 | ₦20,000 | ₦30,000 |
| Repay first installment | ₦95,000 | ₦20,000 | ₦20,000 |
| Sign out and back in | ₦95,000 | ₦20,000 | ₦20,000 |

The user can account for ₦95,000 available plus ₦20,000 saved less ₦20,000 owed. Only the ₦5,000 electricity purchase reduced net funds. Do not count borrowing as income or savings contributions as spending.

## P6 • additions with demonstration value

Add a unified statement, receipt search and a notification inbox with upcoming repayments and bill outcomes. Then use Python and OpenRouter for read-only summaries. Compute amounts in Java and pass minimal authorized evidence. Never let a model post transactions, approve loans, reveal other accounts or request secrets. Use deterministic fallback and mocked provider tests. Preserve the existing M4–M7 AI, Next.js, testing and hosting roadmap. P1–P6 are product workstreams, not renumbered engineering milestones.

## Copy into Codex • next working session

Read AGENTS.md, README.md, docs/implementation.md, PHASES.md, this file, guides/POSTGRES.md, guides/THREATS.md, the provider contract and affected source and tests. Inspect Git status and the current handoff. Preserve newer work and the separate teaching lab. Do not reset the database, modify applied migrations, access real credentials, enable a listener, push, deploy or call a paid API.

First compare the working tree to M3.7. If M3.8 is still next, demonstrate the lost-response failure with a failing disposable PostgreSQL test, then implement the smallest safe recovery change. Verify UNKNOWN, retained hold, same reference, repeated lookup, restart and no extra debit. Do not claim full settlement if only uncertainty is tested. If already implemented, verify the evidence and avoid duplicating it.

Next create a short ownership decision record mapping the existing session-bound tables, cleanup code, security rules, cursors and idempotency claims to durable registered owners and isolated demo worlds. Show how two independent registered wallets can transact without exposing private records. Identify proposed additive migration steps, rollback, concurrency and test cases. Update the product backlog to include P1–P6. Stop before changing persistent identity or deploying.

Run applicable repository checks, including the PostgreSQL profile and Go race suite when available. Update README, implementation history and phase status only with verified facts. Report files changed, actual results, unverified items and the next P1 test. Explain why a login session can expire while a wallet remains. In each later session implement one verified product slice at a time, preserving existing security controls.

## Security references

- [OWASP authentication guidance](https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html)
- [OWASP session management guidance](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html)
- [OWASP object-level authorization](https://owasp.org/API-Security/editions/2023/en/0xa1-broken-object-level-authorization/)
