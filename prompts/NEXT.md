# Implementation prompts for later sessions

Copy the standing instructions and one section below. Repeat a phase with the next unchecked step until its exit checks pass. Start a new session at phase boundaries. Keep only one coding assistant editing at a time.

## Standing instructions

Read AGENTS.md, README.md, docs/implementation.md, PHASES.md and applicable contracts and tests. Inspect the actual repository and Git state. Choose the first unfinished behaviour in the named milestone. Explain it using a concrete example, identify affected files and write a failing acceptance test first. Implement the smallest complete change, run relevant checks, inspect the diff and update README.md and docs/implementation.md with verified progress, limitations and the next step. Preserve unrelated files. Do not invent results. Explain the Java or Go syntax I need to understand. Finish with one practical exercise. Stop at the current phase boundary. Never print secrets, provision paid resources, publish remotely or deploy without separate authorization. Keep money simulated and all assistant tests offline from LLM providers.

## M2A • Preserve the lab and start Spring Boot

Read docs 02, 03, 04, 05, 06 and 09. Verify a local checkpoint. Preserve this runnable M1 application under examples/java-lab, updating paths, CI, VS Code tasks and README so the lab still runs. Rerun both lab test groups after moving it. Do not overwrite files. Generate a Java 21 Maven Spring Boot core with pinned wrapper and compatible dependencies listed in guides/ACCOUNTS.md. Review generated files before merging. Start with a tested generic readiness route and deny access elsewhere. Keep the API loopback only. Provide exact PowerShell commands and explain constructor injection. If dependency downloads are unavailable, preserve the existing lab and report the precise missing dependency.

## M2B • PostgreSQL ledger and session security

Implement one slice per turn in this order. First add local Compose, a health check, ignored credentials and Flyway migrations with a disposable Testcontainers database. Then build FR01 session creation, reset and object isolation. Next implement FR02–FR04 using a unique key claim, normalized hash, ascending account locks, immutable balanced journal entries and reconciliation. Then add the versioned API, CSRF checks, receipt/history and error contract. Use actual PostgreSQL for T01–T04 and T09. Never claim a single-JVM lock proves multi-instance safety. Test a crash between debit and credit. Document migration recovery and clean startup.

## M3 • Go provider and Java reservations

Use docs 02, 03, 05, 06, 09 and 11. First write Go contract tests for a deterministic provider using only synthetic fixtures and an injectable clock. Then implement submit and lookup with stable references, bounded goroutines, context deadlines and authenticated service calls. Integrate Java holds, outbox retry leases and UNKNOWN recovery. Simulate lost replies and duplicate confirmations. Run go test ./..., go vet ./..., the race detector where supported and the Java reservation race. Show evidence of one posting after restart.

## M4 • Risk engine and OpenRouter

Follow doc 07. Generate reproducible synthetic data, compare a rule baseline with a small model using chronological splits and report measured limitations. Add typed FastAPI scoring, authenticated requests, REVIEW policy in Java and scoped reviewer rejection. Test deterministic templates first. Add a disabled OpenRouter adapter with allowlisted configurable models, mocked cost accounting, strict evidence validation and a hard budget fallback. No financial tools for the model. Pass T06 and T07 with no paid calls. Label synthetic metrics clearly.

## M5 • Next.js public banking experience

Preserve guides/PRODUCT.md and guides/PRESENT.md. Implement the three-minute PRD flow screen by screen. Start with an accessible no-registration session and a same-origin server proxy. Never expose private URLs, credentials or arbitrary upstream selection. Add transfer, receipt, scoped history, Command and the four isolated Lab cases. Distinguish live outcomes, cold starts and sample previews. Run Playwright at 360 px and desktop widths, keyboard, empty and network-failure paths. Record T08 and T11 evidence.

## M6 • Verify before release

Read docs 04, 08 and 09. Inventory all T01–T12 checks and close the highest-risk gap first. Run local isolated security and performance checks with no cloud load. Verify secret scans, dependency scans, rollback rehearsal, AI budget controls and memory measurements. Prepare a costed Vercel, Neon and Render plan with current provider limits and a clear fallback. Do not actually provision or publish. Report blockers separately from measured evidence.

## M7 • Optional systems work

Pick one proven bottleneck. Demonstrate baseline behaviour, add one bounded change and compare measurements. Introduce Kafka only after a second real consumer, preserve outbox idempotency and rehearse duplicate delivery. Use local Kind and tracing separately to respect 16 GB RAM. Keep all cloud changes as proposals.
