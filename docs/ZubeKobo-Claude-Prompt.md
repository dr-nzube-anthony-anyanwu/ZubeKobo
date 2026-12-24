# Claude Code or Codex | ZubeKobo account numbers

Copy the text below into the coding assistant with the current ZubeKobo repository open.

---

Implement the registered customer account-number feature described in docs/ZubeKobo-Account-Numbers.md. Treat this as a continuation of my current project. Read AGENTS.md, CLAUDE.md, README.md, PHASES.md, docs/implementation.md, the new specification, relevant OpenAPI contracts, security guides and product branding first. Check actual Git status, active branch and working tree. Respect existing edits and any ongoing Next.js migration. Do not replace my project with an earlier starter kit or assume a milestone is current.

Before editing, trace the present registration, lookup, saved recipient, review, confirmation, idempotency, transfer, receipt, statement and inbox paths. Find all places where a wallet reference appears. Explain which remain internal, which change in customer screens and how to preserve existing records. Reuse the underlying financial services. Do not create a second ledger or change the Go provider for customer-to-customer payments.

Implement in small verified steps. Write the relevant failing tests before each change. Proceed through the steps that can be completed safely with disposable fixtures.

1. Add an immutable ten-digit string alias per eligible registered primary NGN wallet. Preserve leading zeros. Add new migrations in the correct stream. Make allocation collision-safe, database-enforced and repeatable. Backfill existing wallets on a disposable upgrade fixture. Preserve all balances, verification status, history, saved recipients and opening grants. Test a second run and a concurrent signup.
2. Extend the authenticated own-wallet and existing name-resolution and payment flows. Keep internal keys private. Protect lookups from abuse and data leakage. Bind review to recipient and amount. Preserve server-side limits, holds, confirmation, transaction identity and retries after an uncertain response. Account numbers are identifiers only. Follow the specification for exact acceptance cases.
3. Update the active customer interface. Display Account number, Copy and Receive. Provide formatted digits on screen and a clean ten-digit copy. Include a branded share card, local QR generation and safe manual entry. Add scan support where the current stack permits. Keep honest simulation wording on shared artifacts. Revalidate saved beneficiaries. Remove technical references from customer-facing labels. Use the project’s emerald and lime visual system. Do not change the staff access model.
4. Run the applicable Java and disposable PostgreSQL suites, contract checks and existing browser tests. Add two-customer tests for ₦20,000, replay and both statements. Verify desktop and mobile widths, an existing saved recipient, invalid numbers, clipboard fallback and QR round trip. Ensure the registered flows and isolated Try demo still work. Do not weaken checks or manufacture evidence.
5. Update affected documentation, API types and handoff history. Report exact files, tests, results, pending items, rollback and a simple two-browser walkthrough. Explain the difference between account number, wallet ID and transaction reference in beginner-friendly English.

Do not touch the persistent database, use actual bank details, enable paid calls, upload data, push or deploy. Never display secret values. If a persistent upgrade is needed, provide the reviewed backup, verification and rollback procedure for my separate approval. Leave the old application usable while the new work is being verified.
