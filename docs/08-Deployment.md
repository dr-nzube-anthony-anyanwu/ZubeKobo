# ZubeKobo | Infrastructure and deployment

**08 / 12 · Design v1.0 · 17 December 2026 · Simulation only**

## Local first, then a public demo

Keep the Markdown pack at the root of D:\tecnologies\zubekobo. Open this directory in VS Code. The pack contains design documents only. The application, Compose files, wrappers and CI workflows must be created during implementation.

### Windows development sequence

1. Check git --version, java -version, docker version and docker compose version in PowerShell. Target JDK 21 and Maven Wrapper. Add Go, Python and Node when their milestones begin. Record exact tested versions in the repository.
2. Create an ignored .env from placeholders. Use independent local secrets. Bind local PostgreSQL to loopback on 5432. Store its data in a named volume. Keep an export before changing storage or disconnecting the SSD.
3. Implement the Compose db service. After it exists, run docker compose up -d db and docker compose ps. Start Java on 8080, Go on 8081, Python on 8000 and Next.js on 3000. Run migrations once before accepting traffic.
4. Add /health/live and /health/ready to each service with generic responses. A down LLM must not fail banking readiness. Run the demo with synthetic seeds and stub providers first.
5. On the 16 GB laptop run only the active profile. Add Kafka, Valkey, Prometheus, Grafana, OpenTelemetry and Kind separately for focused labs. Keep heavy training and load generation outside the public deployment.

### Configuration inventory

- **Web** uses CORE_BASE_URL and a server-only proxy credential. Expose no service keys through NEXT_PUBLIC variables.
- **Core** uses DATABASE_URL, DB_USER, DB_PASSWORD, PAY_BASE_URL, AI_BASE_URL, CSRF and signing secrets. Use the Java driver’s expected connection format and TLS verification in cloud.
- **Go and Python** each receive only their own verification secret. Python alone gets OPENROUTER_API_KEY, MODEL_PRIMARY, MODEL_SECONDARY and AI_ENABLED. Start disabled.

## Release and recovery runbook

### Candidate public topology

Use [Vercel Hobby](https://vercel.com/docs/plans/hobby) for a personal, non-commercial Next.js demonstration. Use [Neon](https://neon.com/pricing) for persistent Postgres and [Render](https://render.com/docs/free) for three HTTP services if memory and shared hours permit. Recheck eligibility, quotas and billing controls before release.

Render’s 750 monthly free instance hours are shared. Three services awake eight hours daily for 30 days use 720 hours before overhead. Idle wake-ups can take around a minute per service. Stop unused previews. Do not rely on local files for persistence. Exclude Contabo, Supabase and Ollama from this plan.

### Deployment order after authorization

1. Build pinned images and run document 09 checks. Tag the commit and save image digests. Verify no real data or secrets entered the build. Export a restorable demo snapshot.
2. Create the cloud database with separate migration and runtime roles. Use a small connection pool. Apply backward-compatible Flyway additions and verify opening journals.
3. Deploy Go and Python with service authentication, then Java. Restrict public ingress where supported. Verify unsigned calls fail even where private networking is unavailable.
4. Deploy the web proxy, set the expected origin and secure cookies, and run a fresh session transfer, replay, risk review and reset. Measure cold start and memory. Enable paid inference only after the key cap is verified.
5. If resources fail, keep a labelled recorded walkthrough and a smaller live Core path. Publish the full three-service local run separately. Never present sampled results as live.

### Rollback

For isolation or balance failures, disable writes immediately. Restore prior compatible images and settings. Roll forward a corrective migration if needed. Restore snapshots into a separate database and verify before switching. Reconcile balances and inspect pending holds before reopening. Document commit, cause, duration and retest result.

[Project index and coding instructions](../AGENTS.md)
