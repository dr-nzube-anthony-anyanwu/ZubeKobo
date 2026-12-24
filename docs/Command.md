# ZubeKobo Command | Platform owner dashboard

Proposed companion to docs/ZubeKobo-Personal-Banking.md • 18 December 2026

Status: design and implementation prompts only. Add to docs/ in the current repository. Preserve the existing handoff. Use this for platform oversight. A customer's wallet ownership never conveys platform permissions.

## What the owner should be able to answer

- How many people registered, signed in and completed their first transfer this week?
- Which payments need attention and how much remains held?
- What did customers save, borrow, repay or spend on bills?
- Are there unresolved security alerts, reconciliation issues or service outages?
- Who accessed a sensitive case or changed an operational setting, when and why?

## Three separate experiences

1. Customer dashboard. The customer sees their own simulated personal finances.
2. Private Command. A separate staff sign-in opens /command. Protect the page, API and every object independently. Use a distinct staff identity and MFA, even for the founder. A hidden link is never a permission check.
3. Presentation preview. An optional /demo/command uses an isolated fictional dataset, read-only endpoints and a permanent “Sample data” label. It cannot query private Command endpoints. Never share the owner's credentials in a presentation.

## First screen and navigation

Start with a 7-day range, today/30-day options, Africa/Lagos date boundaries, source environment, last refresh and an explicit simulation banner. Top row shows registered customers, active customers, successful transfer volume and unresolved payments. Below it show a daily trend, a prioritised exception queue and a recent activity timeline. Each number opens the matching filtered view only when authorized. Show unavailable data as “Not connected” and genuine zeroes as zero. Never fabricate metrics.

| View | Owner sees by default | Limits |
|---|---|---|
| Customers | Registrations, status, masked wallet reference, last activity time | No unrestricted profile browsing |
| Payments | Counts, sums, status, time, masked reference, pending age and active holds | Never retry or settle from a dashboard click |
| Savings | Total goal balances, deposits, withdrawals and completed goals | No private goal names |
| Loans | Applications, disbursed principal, outstanding principal, arrears and repayments | No credit approval or loan changes |
| Bills | Provider success rate, confirmed purchases and unresolved amounts | No meter details or tokens |
| Security | Failed sign-in trends, denied access, flagged event summaries | No raw device fingerprints, IP history or credentials |
| Operations | Service readiness, oldest outbox event, reconciliation exceptions, model usage and cost | No console, logs containing secrets or API keys |
| Audit | Staff actor, permission, masked target, timestamp, outcome and reason | Append-only for runtime roles |

### Counting rules

Use UTC storage and half-open date intervals. Label event counts separately from balances as of a specific time. Separate registered, demo and test populations. Exclude staff, demo fixtures and automated checks from customer metrics. Active means distinct registered customers with a successful customer login in the range. First transfer means the earliest posted outgoing internal transfer for each customer.

Count each POSTED internal transfer once by payment ID, irrespective of retries, two ledger lines or multiple events. Do not add opening grants, savings movements, loan proceeds, repayments or provider purchases to internal transfer volume. Present reversals separately. Held amounts are reserved funds, not spending. Calculate from Spring Boot and PostgreSQL in integer kobo. Never give the browser database credentials.

Example acceptance fixture: two registered customers, one ₦20,000 transfer retried ten times and one ₦5,000 bill in UNKNOWN. Expected internal volume ₦20,000, transfer count 1, bill holds ₦5,000, successful bill purchases 0. A later confirmed bill appears once under bills and releases the active hold through normal settlement. Refreshing the dashboard never changes the ledger.

## Permissions and privacy

Start with PLATFORM_OWNER, CUSTOMER and DEMO. PLATFORM_OWNER receives aggregate reporting, masked event summaries, service health and redacted audit read access. Start read-only. No automatic inheritance of every staff permission. Future support, risk, finance and auditor roles get explicit capabilities and assigned case scopes. A user cannot assign their own role.

- Bootstrap the first owner through a one-time controlled local administration procedure with no default password. Fail closed if unconfigured. Never promote the first signup, trust a client role field or assign by matching a name or email. Require MFA enrollment before private access. Document safe recovery and revocation. Keep customer and staff sessions separate. Recheck authorization on each request and invalidate access after revocation.
- Do not display passwords, PINs, hashes, OTPs, recovery codes, tokens, private AI conversations, full identifiers, raw prompts or secrets. Disclose what the demo records. Collect structured business events rather than keystrokes or recordings. Keep event retention bounded and documented.
- Detailed case access is a later feature requiring a separate permission, case assignment, purpose, reason, fresh authentication, expiry and an audit record. No arbitrary customer impersonation or unrestricted exports. No permission to edit balances, alter journals, approve one's own actions or delete audit entries.
- Later operational actions such as suspension or reversal requests require scoped commands, step-up authentication and audit. Require independent approval for high-impact actions. Keep such actions disabled when a second authorized reviewer is unavailable. Java alone posts ledger changes.

## Implementation slices

1. During P1, map durable customer identity, staff identity and temporary demos. Design authentication, permission checks, audit and safe owner provisioning together. Preserve M3.8 recovery tests.
2. After P1, implement a read-only Spring Boot GET /api/v1/command/overview with bounded date range, explicit permission, MFA and server-side filtering. Return asOf, timezone, scope, counts and amountKobo fields. Set no-store. Test unauthorized requests before UI work.
3. Add a masked activity feed with cursor pagination. Use committed business records and deduplicate events. Show safe event type, time, status and masked reference only. Avoid holding financial locks during analytics queries.
4. Add the private overview page and isolated presentation preview. Add savings, bills and loan widgets as their respective product modules pass tests. Keep unavailable modules clearly identified.
5. Test privilege revocation, cross-session access, redaction, temporary-data cleanup, desktop, keyboard and phone layouts. Verify no private data is cached after logout.

## Required proof

- Anonymous request receives 401. Authenticated customer and demo requests receive 403. Direct page navigation, forged role fields and object-ID changes cannot bypass server checks.
- Staff without completed MFA cannot access protected data. Owner with correct permissions sees only allowed fields. Revoked staff lose access on the next request.
- Presentation preview cannot query private data. Resetting a demo never changes registered totals. No forbidden values appear in JSON, HTML, logs, caches or error responses.
- Replays and paired entries do not inflate totals. Test day boundaries, empty results, unavailable provider, pagination and stale data. Confirm overview reads never mutate financial records.
- Record actual command, test result and remaining gaps in docs/implementation.md. A passing local test is not deployment approval.

## Prompt A • paste into Codex now

Read AGENTS.md, README.md, PHASES.md, docs/implementation.md, docs/ZubeKobo-Personal-Banking.md and docs/ZubeKobo-Command.md. Inspect the actual Git status, latest migrations, security configuration, session cleanup and authorization tests. Preserve uncommitted work. Treat these two expansion documents as requirements, never implementation evidence.

Continue the existing recovery milestone first if still outstanding. Do not duplicate verified work. Incorporate private platform oversight into the P1 identity decision before writing owner-related migrations. Map current session-scoped records to durable customers, separate staff identities and isolated demos. Produce a permission matrix, ownership and cleanup rules, bootstrap and MFA design, threat cases, candidate API contracts, accounting definitions, acceptance tests and phased backlog. Update affected planning documents and the handoff without marking planned features complete.

For this owner-dashboard task stop at design and tests planned until the identity prerequisite is verified. Do not reset persistent storage, rewrite migrations, create owner credentials, expose secrets, enable live payment traffic, deploy, publish or use paid services. Explain in plain language what exists, what changed, the first failing test to write and what remains.

## Prompt B • after P1 authentication is verified

Re-read both expansion documents and verify identity, session revocation and MFA in the working tree. If prerequisites are incomplete, implement the first missing security prerequisite in isolation before exposing Command. Otherwise implement one read-only overview slice. Start with failing authorization and redaction tests, then implement the minimal Java projection and verify the duplicate-transfer fixture. Use disposable PostgreSQL, the existing wrappers and documented test commands. No production data. Add a responsive page only after server checks pass. Keep the public preview separate. Do not introduce balance editing, impersonation, bulk exports or public admin credentials. Report exact changed files, executed tests, failures and unverified items. Update the handoff and identify the next slice.

Reference: [OWASP Authorization Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html).

## Verification oversight · added 23 December 2026

Command will also cover [ZubeKobo Verify](KYC.md): tier distribution, upgrade backlog and review time, rejection reasons and limit declines, all with masked references. Reviewing a Tier 3 application needs the explicit `verify.review` permission, staff MFA, a reason and an audit record. The platform owner stays read-only by default. Downgrades and suspensions need a second reviewer. Nobody can edit a tier directly or approve their own case. This arrives in phase F, after staff access. FR23 and T27.

## Status · phase F, 23 December 2026

Built locally: one-time owner setup, password plus authenticator code, the overview for today, 7 days and 30 days in Lagos time, masked activity, Tier 3 review with a fresh code and the append-only staff audit. The owner starts read-only. Review is a separate grant. Not yet built: the public sample preview, trends, fraud and health panels, filters, exports, staff management and AI cost reporting. See [README](../README.md#open-command).

## Status · phase I, 24 December 2026

**PIN resets and security** appears for staff with `SECURITY_REVIEW`. It shows masked reset requests (with wrong-PIN and lockout counts for the day), Shield's observation counts by reason and masked security activity. Approving or rejecting a reset needs a fresh authenticator code and is audited (`decide pin recovery`). Approval ends the customer's sessions; the customer then sets a new PIN after their password. Staff never see, set or approve a PIN or a payment.
