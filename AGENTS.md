# ZubeKobo | Repository instructions

**12 / 12 · Design v1.0 · 17 December 2026 · Simulation only**

## Start here

This is document 12. Apply these instructions throughout ZubeKobo. Start each session with the [root README](README.md), the current handoff and latest entries in [implementation history](docs/implementation.md), [current phases](PHASES.md), [user experience](guides/PRODUCT.md), [runtime boundaries](guides/STACK.md) and [presentation acceptance](guides/PRESENT.md). Build for general users, presenters and technical audiences. Keep engineering controls optional. Use a Python .venv only under services/intelligence when M4 begins. Never assume a runtime, service, command or deployment already exists. Inspect the tree, relevant git status and applicable instructions before changing anything. Preserve unrelated work.

### Product expansion · 18 December 2026

Read [Personal Banking](docs/Personal-Banking.md), [Command](docs/Command.md) and the [P1 ownership decision](docs/P1-Ownership.md) before identity, ownership or staff work. They define planned scope. Check actual evidence in the handoff. Preserve M0–M8 alongside P1–P6. Deliver work in the [delivery phases](docs/10-Roadmap.md#delivery-phases) A–F. Read [ZubeKobo Verify](docs/KYC.md) before changing payments, limits or verification. Read the [mobile plan](docs/Mobile.md) before changing authentication, sessions, API contracts or rate limits, and keep the backend usable by a future native app.

- Create account and Log in are the planned main experience. Ada and Emeka remain optional Try demo fixtures. Login expiry cannot delete registered records. Demo reset and cleanup can affect only disposable demo worlds.
- Keep all applied Flyway files intact. Use additive migrations and disposable PostgreSQL first. Never reset the persistent volume, delete financial records or enable live provider traffic. Persistent changes, pushes, publication, deployment and expenses require explicit authorization.
- Establish separate staff identity during P1. No first-signup promotion, public provisioning, default password or client role claims. Require controlled bootstrap, MFA, revocation and least privilege before Command. Use audited, masked, authorized data and isolated labelled preview fixtures. No balance editing, journal alteration or audit deletion. AI cannot grant access, approve loans or move funds.

### Read only what the task needs

Read the PRD and requirements for a new feature. Use the index below to find design constraints and test IDs. Markdown is authoritative. Word copies are review snapshots. If the docs disagree, preserve ledger and access invariants, describe the conflict and resolve it before implementing a conflicting change.

- [01 · Product requirements](docs/01-PRD.md)
- [02 · Software requirements](docs/02-SRS.md)
- [03 · Technical architecture](docs/03-Architecture.md)
- [04 · Security and privacy plan](docs/04-Security.md)
- [05 · Database design and ERD](docs/05-Database.md)
- [06 · API and service contracts](docs/06-Contracts.md)
- [07 · AI and agent architecture](docs/07-AI.md)
- [08 · Infrastructure and deployment](docs/08-Deployment.md)
- [09 · Testing and quality assurance](docs/09-Testing.md)
- [10 · Implementation roadmap](docs/10-Roadmap.md)
- [11 · Java and Go learning plan](docs/11-Curriculum.md)
- [Future mobile application](docs/Mobile.md)
- [ZubeKobo Verify · tiered KYC and limits](docs/KYC.md)

### Working agreement

Work one delivery phase at a time and carry it through to a result a person can use in the browser. Inside a phase, build each behaviour test-first: state the requirement, write a failing test, implement and verify. Do not stop after each small behaviour when the next step in the same phase is clear and authorized. Commit at safe checkpoints during a phase. Explain unfamiliar Java or Go concepts in plain language. Give Dr. Tony one prediction or exercise without blocking authorized work. Never trade away ledger tests, authorization, recovery checks or the invariants below for speed.

For a new installation, verify the existing M0 and M1 files first. Inspect the Windows toolchain and existing files. Add only the agreed foundation, including safe ignore rules, placeholder configuration, a threat record and secret checking. Do not scaffold all services. Never invent a successful test result.

Codex should use this root file. For Claude Code, explicitly request that it read and follow AGENTS.md at the start of a session. Keep instructions in one place.

## Implementation and review rules

### Invariants

- Synthetic NGN money only. No real banking APIs, personal records, banking credentials or live funds. Java owns all ledger writes. Use checked integer kobo, balanced append-only entries, demo-session or durable owner scoping, ordered locks and idempotency. A provider timeout preserves the hold.
- Go owns bounded payment simulation and status lookup. Python owns model scoring and evidence explanations. Never allow an LLM to execute financial commands, authorize access or choose an arbitrary endpoint.
- Enforce ownership on every object. Keep secrets, cookies and raw prompts out of tracked files, logs, test output and chat. Never print secret files. Use stubs in tests. No paid API calls, deployment, destructive data operations or external publication without explicit authorization.
- Use local PostgreSQL, Neon for the candidate demo, Render for HTTP services and Vercel for the web UI. Use OpenRouter only for LLM calls. No Supabase, Ollama or Contabo. Keep the 16 GB development profile light.

### Verify in the correct directory

Discover manifests and scripts first. The commands below are intended conventions once the corresponding services exist. Prefer repository wrappers. Avoid installing unrelated tools or changing global settings.

- Java in services/core on Windows — .\mvnw.cmd verify. Run integration tests with a disposable PostgreSQL instance. On Linux use ./mvnw verify.
- Go in services/pay — go test ./... and go vet ./... . Run go test -race ./... when supported.
- Python in services/intelligence — python -m pytest from the selected virtual environment. Stub OpenRouter and test fallback and evidence validation.
- Next.js in web — inspect package.json and the lockfile. Run declared lint, type-check, tests and build with the selected package manager.

## Installation guidance

Before asking the builder to download, install or configure anything, check the existing environment and update [the central installation guide](guides/INSTALLATION.md). Use it for every milestone. Separate required prerequisites from optional editor tools and future work. Include the reason, official download source, Windows and VS Code steps, verification, expected result, recovery and any cost or system changes. Link specialized instructions from that file. Record verified setup outcomes in the implementation history. A setup question alone does not authorize an installation.

## Living documentation

At the end of every delivery phase, and after any standalone fix, update [README.md](README.md) and [docs/implementation.md](docs/implementation.md) in the same change. Mid-phase checkpoints need only an accurate commit message plus any contract or migration notes they introduce. Keep the README concise and accurate about what runs, how to verify it and current limits. Refresh the handoff at the top of the history and append a dated entry using its template. Preserve older evidence and record corrections explicitly. Update PHASES.md, affected guides, contracts, tests and prompts when their scope changes. Verify links, commands and the staged diff before reporting completion. Never include credentials, real financial data, private machine details, raw prompts or unsanitized logs.

## Completion report

List the behaviour changed, requirement and test IDs, files touched, commands actually run, results, skipped checks and remaining risk. Update affected Markdown contracts and tests in the same change. For a migration include a recovery plan. End with a short learning checkpoint.
