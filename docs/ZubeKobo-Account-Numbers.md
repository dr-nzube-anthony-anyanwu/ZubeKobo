# ZubeKobo | Account numbers, Send and Receive

Product and engineering specification • 24 December 2026 • Proposed extension to the registered NGN wallet

## Purpose and boundaries

A customer can say “Send it to my ZubeKobo account”, share one stable number and see the incoming transfer in Activity. The recipient does not need to know how the wallet is stored. Keep the ledger, existing wallet reference and primary keys intact. A number is a public routing alias within this simulation only. It never proves identity or grants read, login, payment or administrative access.

This design follows the December 23 handoff. Verify the live branch first. The documented flow already resolves recipients and confirms transfers by wallet reference. Extend that flow instead of building a second transfer engine. Preserve the independent teaching lab and isolated Try demo. Do not assign transferable references to temporary demo actors, internal clearing accounts, staff identities, savings pots, loan records or system accounts.

## Customer experience

### Dashboard and account creation

After registration and on every return, show the current user's actual display name, account number, copy button, available balance and two clear actions, Send and Receive. Replace “Wallet address” and “Wallet reference” in ordinary customer-facing controls with “Account number”. Wallet remains a suitable name for the balance. Never hardcode a user, number or balance.

Example layout using fictional test data:

> **Anthony Anyanwu**  
> ZubeKobo · Personal  
> **Account number** 080 462 5193   [Copy]  
> Available balance ₦100,000.00  
> [Send money]   [Receive money]

Store and copy exactly ten ASCII digits including the initial zero. Render as three, three and four digits. Use a text input with numeric keyboard hints. Accept bare digits and the displayed grouping when pasted. Trim outside whitespace, reject other formats, non-ASCII digits, signs, exponents and truncated or overlong values. Validate again in Java. Do not convert to a number anywhere, including generated TypeScript clients or QR decoding.

### Receive money

Use the approved emerald, lime and ivory design, ZK mark and restrained weave. Open a sheet on mobile and a dialogue on desktop. Show account name, platform, number and a compact line “ZubeKobo only · Simulated funds”. Never display balance, email, KYC level or private data on the share card. Copy number gives accessible feedback only after success. If blocked, offer selectable text. Sharing uses native sharing when supported and a copy-details fallback. Cancellation is not an error.

Suggested share text:

> Send to Anthony Anyanwu on ZubeKobo  
> Account number 0804625193  
> Simulation only. Use within ZubeKobo. No real money moves.

A fictional number can coincide with a real account elsewhere. Do not claim globally unused numbers, external bank compatibility, NUBAN validation or live payment network access. Retain discreet simulation identification on shared details, QR cards, receipts and exports.

### Send money

1. Choose “To ZubeKobo account”. Enter ten digits, select a saved recipient or use an in-app QR reader when available.
2. Resolve the complete number on the server. Return only the permitted display name and masked number to the sender. Clear the name immediately on edits, cancel stale lookups and ignore late responses. No partial matching or directory. Show “We couldn’t confirm this ZubeKobo account. Check the number and try again.” for unavailable targets.
3. The recipient's resolved name must be visible alongside any personal nickname. Show amount, supported optional narration, fee and total. Do not invent a fee. A name match alone cannot identify an account.
4. Require review and explicit confirmation. Changing any financial detail invalidates the review. Preserve the existing authorization and safe retry flow. If transaction PIN support is absent, track it as a separate protected change. Never add a cosmetic PIN field or claim it is enforced.
5. Recheck recipient, source ownership, account state, available funds after holds and the existing verification limits server-side. A changed recipient name after review requires a fresh review before first posting. Never silently redirect or auto-send.
6. Reuse existing receipts and statement entries. Show masked counterpart numbers and the original transaction reference. Confirm the recipient inbox and both statements update once. Show the sender outcome via the existing receipt and Activity. If adding a sender inbox event, deduplicate separately per recipient, payment and event type.

### Personal QR

Generate locally with a reviewed library. Proposed payload for the example above is ZK1:NGN:0804625193. Encode no name, credential, amount, URL or login token. Provide typed entry and copy alternatives. On scan, accept only that exact version, currency and ten-digit shape. Never open arbitrary URLs. Resolve again through the authenticated API, display the name and require confirmation. No payment on scan. Browser camera access is optional and user initiated. Stop camera tracks on close. Reuse the format in the future Expo app. If scanning is deferred, hide the scan action and document what was actually tested.

## Storage and safe migration

- Inspect the current migration streams, schema, role grants, account lifecycle and registration transaction. Do not assume the next version number. Use new additive Flyway migrations. Never edit applied migrations.
- Prefer a dedicated mapping from the stable primary registered NGN wallet ID to a unique ten-character string. Example constraints are a wallet foreign key with unique ownership and a UNIQUE NOT NULL account number with a check for exactly ten ASCII digits. Enforce eligible wallet type and currency at the appropriate boundary. Keep a closed number retired and never reassign it to another customer.
- For new accounts allocate within the existing registration transaction. Generate ten random decimal digits independently of phone, BVN, NIN, username and database sequence. Let PostgreSQL enforce uniqueness. Use conflict-safe insertion and bounded retries on number collisions. For an existing wallet return its mapping. If allocation is exhausted, fail cleanly without a partial grant. Do not catch unrelated constraint violations as collisions.
- Support repeat registration and concurrent workers without additional wallets, opening grants or number changes. A number survives logout, login expiry, restart, password and profile changes and tier upgrades.
- Before rollout, test against a disposable database upgraded from the previous working revision. Include registered customers, an unverified recipient, saved recipients, closed accounts, posted transfers, pending holds, savings, loans and isolated demos. Pause legacy registration writers during cutover or ensure all writers dual-write before backfill.
- Backfill only missing mappings in repeatable batches. Compare active eligible wallets with assigned numbers, find duplicates and orphans, verify unchanged balances, holds, journal totals and history. Check a second run creates zero rows. Preserve every saved nickname and the existing 50-recipient limit. Resolve old references internally. Never guess a destination from a name. Mark unavailable entries for review.
- Cut over customer screens behind a reversible switch. Keep the old internal route operational for supported older clients. Disable public legacy input after migration and compatibility checks. Do not print numbers into old immutable ledger rows. Roll back UI behaviour independently of additive mappings. Preserve the mapping table and avoid issuing any second numbers. Require backup, restoration rehearsal and owner approval before changes to the persistent SSD-backed environment.

## API and security

Prefer extending existing contracts. Suggested route names are illustrative and must match the actual OpenAPI conventions.

| Operation | Contract |
|---|---|
| Own account | Extend authenticated own-wallet response with accountNumber as a string, displayName and currency. Expose full value only in permitted own-account views. |
| Resolve | Authenticated POST with accountNumber in the body. Never put the number in a URL. Return minimal recipient details and a short-lived opaque review reference scoped to the sender and target. Reuse an equivalent existing review mechanism. |
| Confirm | Use the existing transfer command with a single unambiguous destination, server-bound review data and original idempotency key. Reject conflicting reference and number fields. Never accept a client-supplied source identity. |

Retain existing CSRF, origin, session and role checks. Apply per-customer and network lookup budgets, backoff and 429 handling. Redact account numbers and credentials from logs, tracing, analytics and Command. Return no private recipient details. Do not send data to external QR generators, OpenRouter or real banks. Restrict self-transfers, cross-demo transfers and ineligible targets.

Keep one idempotency namespace across clients. Normalize destination to the stable internal ID in the canonical business payload. Preserve compatibility with previously stored command hashes. For an authenticated replay of an already committed payment, return the original outcome before evaluating changed balances, quotas or expired review references. Reject changed business details. A fresh uncommitted request still needs current authorization. Test recovery after a lost response, including expiry of a review reference. Do not modify the Go provider for internal transfers.

## Acceptance checks

1. Fresh and existing customers each get exactly one number. Concurrent duplicate registration, forced collisions and retries never duplicate an opening grant. Leading zeros survive database, API, UI, copy and QR.
2. Unverified registered customers can receive under the documented rules. They cannot send before Tier 1. Demo, closed, self and system targets cannot receive through this route.
3. Two fictional registered customers start at ₦100,000 each. A verified sender sends ₦20,000 to the other. At zero fee the resulting balances are ₦80,000 and ₦120,000. A same-key retry must leave one transfer, two opposite posted lines and one recipient notification.
4. Preserve existing Tier 1 limits, reserved funds and concurrent-spend protections. Existing saved recipients still lead to the same accounts after migration. Statements reconcile before and after.
5. Test invalid input, foreign access, stale lookup, recipient change, expired review, altered payload, rate limits, log redaction and duplicate callbacks. QR parsing rejects foreign versions, external URLs and embedded commands.
6. Check 360, 768 and 1440 px, keyboard, focus return, copy and share fallbacks, cancellation, QR round trip, login and restart. Record which browser checks actually ran. No claim of native testing until Expo exists.

## Definition of done

Version API changes, update generated types and document migration recovery. Align README, roadmap, product guide, security notes and affected tests. Append actual results to docs/implementation.md. Keep completed, deferred and unverified work distinct.
