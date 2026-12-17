# Tools and accounts by phase

## Today

You can run the lab offline once JDK 21 is installed. Keep using your signed-in VS Code coding assistant. No Supabase, Ollama, Contabo, live financial provider or new Gmail address is needed. Tool and hosting plans can change. Check each provider before choosing a paid setting.

## Local history and optional remote backup

Git is a local tool. A GitHub account is needed only for a hosted repository and GitHub Actions.

1. Use your existing [GitHub](https://github.com/) account or select Sign up, verify your email and enable two-factor authentication. Save recovery codes privately.
2. After the local checkpoint, create a private repository called zubekobo. Leave the README, license and gitignore options unchecked to avoid a second starting history.
3. Review .gitignore, run a full secret scan such as [Gitleaks](https://github.com/gitleaks/gitleaks), verify no credentials in history and decide whether to upload. The included Guard script does not inspect history.
4. Only when ready to upload, check `git remote -v`. If no origin exists, use `git remote add origin https://github.com/YOUR_USERNAME/zubekobo.git` after replacing YOUR_USERNAME. Verify the address. Run `git push -u origin main` for a main branch. Sign in through the browser. Do not paste a token into a prompt. Check Actions for the new run. A local commit is sufficient for now.

## M2 to M5 dependencies

- M2: [Spring Initializr](https://start.spring.io/) generates the Maven Wrapper. Choose Java 21, a compatible stable Spring Boot release, Maven, Jar, Spring Web, Validation, Security, Data JPA, PostgreSQL Driver, Flyway and Testcontainers. Check the PostgreSQL-specific Flyway module. Generate in a temporary directory and review before copying. Keep the local lab. Follow [Spring’s guide](https://spring.io/guides/gs/spring-boot/).
- M2: use your existing Docker installation or follow [Docker Desktop Windows setup](https://docs.docker.com/desktop/setup/install/windows-install/). Check Windows requirements and licensing first. Verify Docker engine and Compose with `docker version` and `docker compose version`. PostgreSQL runs in a container. DBeaver is optional.
- M3: use the Windows installer from [Go](https://go.dev/dl/). Reopen PowerShell and verify `go version`. Go’s Windows race detector may need a compatible C toolchain. Keep a Linux CI check if unavailable.
- M4: install supported [Python](https://www.python.org/downloads/windows/). Verify `py --version` and create a virtual environment under services/intelligence with `py -m venv .venv`. Use the environment’s Python executable to install locked dependencies. Keep HTTP calls mocked.
- M5: use [Node.js LTS](https://nodejs.org/) compatible with the selected Next.js version. Check `node --version` and `npm.cmd --version`. Add TypeScript, Tailwind, shadcn/ui and browser tests in web only.

## Optional paid inference, after offline checks

Sign into your existing [OpenRouter](https://openrouter.ai/settings/keys) account. Create a separate ZubeKobo key. Set and verify the proposed $3 monthly spending limit before enabling calls. No top-up required for the offline workflow. Store it privately in the Python service environment only. Never use a NEXT_PUBLIC variable. Set AI_ENABLED only after per-session quotas, cost logging and fallback tests pass. If the limit is unavailable or unverified, leave inference disabled.

## M6 only • public demo accounts

1. On [Neon](https://neon.com/) sign in, select the free option, create an isolated project with synthetic data and record the region. Use separate migration and runtime credentials. Store connection settings in the hosting secret manager.
2. On [Render](https://render.com/) sign in and authorize only the selected repository. Create a web service per approved Docker build, selecting the correct build context and free option where available. Start with Go and Python, then Java. Check authentication, service URLs, readiness and memory. Keep keys separate.
3. On [Vercel](https://vercel.com/) sign in, import the web project from GitHub, choose web as root, configure the Java URL and server-only proxy secret, then test a preview. Verify personal-use eligibility. Configure the exact allowed origin on Java. Never deploy the M1 lab.
4. Before any deployment recheck the free tiers, spending limits and access controls. Require explicit authorization for creation, publication or paid actions. Leave the full build local if quotas fail and publish only a clearly labelled walkthrough when approved.
