# ZubeKobo

**▶ [How to start ZubeKobo, step by step](START-ZUBEKOBO.md)**: the simple guide to follow every time, for the website, the phone app and the emulator.

**[Open the full stage tracker](PHASES.md)** for the current build, next test, customer features, Command and engineering milestones.

**A Nigerian digital banking and payment simulation built for learning and live demonstrations.**

Explore a transfer from review to receipt, see how account balances change and inspect the paired accounting entries behind it. Every person and amount in the demo is fictional. **No real funds move. Keep the application on localhost.**

[Installation guide](guides/INSTALLATION.md) · [Implementation history and handoff](docs/implementation.md) · [Milestones](PHASES.md) · [Product guide](guides/PRODUCT.md) · [API reference](contracts/openapi.yaml) · [Security](guides/THREATS.md)

## Product direction

The personal banking platform offers **Create account**, **Log in** and optional **Try demo**. **Phase A** makes the first two work locally: a fictional account gets its own NGN wallet with a simulated ₦100,000 opening credit that survives logout and return visits. See [Create an account](#create-an-account). **ZubeKobo Command** (phase F) is the private staff side with its own login and authenticator codes. Work now follows [delivery phases](PHASES.md#delivery-phases). **Phase B** adds [ZubeKobo Verify](docs/KYC.md) Tier 1 and transfers between registered accounts within per-payment and daily limits, using sample identities only. **Phase E** adds savings goals and simulated loans with a repayment schedule. **Phase D** adds simulated electricity bills paid through the real Go simulator, with holds, exactly-once settlement and crash recovery. **Phase C** adds the Tier 2 upgrade, with an on-device camera step that sends no image or a sample selfie, and the Tier 3 upgrade, with a sample address and bill and a labelled simulated review. **Phase H** gives every wallet a ten-digit account number with Receive and QR codes, and the **M5** pages put every screen in the new design. **Phase I** adds transaction approval: a PIN or passkey for every money action, freeze, sign out everywhere and a staff-reviewed PIN reset. **M4** adds Shield, which holds unusual transfers for a person to check and explains why, and a monthly Insights page, with AI wording through OpenRouter capped at $0.50. **M6**, the release checks, is in progress. A [mobile app](docs/Mobile.md) is planned for later.

Read the [personal banking brief](docs/Personal-Banking.md), [Command brief](docs/Command.md), [ownership decision](docs/P1-Ownership.md) and [phased plan](docs/10-Roadmap.md#product-workstreams). P1.1 now includes an [opt-in database test](services/core/src/postgres-test/java/ng/zubekobo/core/IdentityBoundaryTests.java) for independent customer and login lifetimes, plus [staff isolation tests](services/core/src/postgres-test/java/ng/zubekobo/core/StaffBoundaryTests.java). [Staff session checks](docs/05-Database.md#staff-session-checks) use synthetic MFA evidence in disposable PostgreSQL. Normal demo startup stays on V5. M3.9 remains the separate settlement task.

P1.2 now tests [internal registration](docs/05-Database.md#p12-registration-transaction) on disposable PostgreSQL. A successful transaction creates a fictional profile, salted credential, NGN wallet, balanced ₦100,000 opening grant, audit record and queued event. [RegistrationTests](services/core/src/postgres-test/java/ng/zubekobo/core/RegistrationTests.java) checks rollback and retries. [Restart tests](services/core/src/postgres-test/java/ng/zubekobo/core/RegistrationRestartTests.java) exercise two Java processes and a disposable PostgreSQL restart. Public signup, login and registered wallet access remain unavailable.

P1.3 connects [shared login limits](docs/05-Database.md#p13-customer-login-limits) to [username and password verification](services/core/src/postgres/java/ng/zubekobo/core/CustomerLogin.java). [CustomerLoginTests](services/core/src/postgres-test/java/ng/zubekobo/core/CustomerLoginTests.java) exercises registered and missing accounts in disposable PostgreSQL. [Internal customer sessions](docs/05-Database.md#p13-customer-sessions) use fresh tokens and check expiry and account changes. [Two-device tests](services/core/src/postgres-test/java/ng/zubekobo/core/CustomerLogoutTests.java) cover per-session logout and activity renewal up to 12 hours from login. [Pre-authentication tests](services/core/src/postgres-test/java/ng/zubekobo/core/CustomerPreAuthTests.java) check the site origin and a one-use browser proof before simulated credential processing. [Password work](services/core/src/postgres/java/ng/zubekobo/core/PasswordWork.java) is limited to two simultaneous customer hashes or comparisons per Java process. [Signup limits](docs/05-Database.md#p13-customer-signup-limits) allow five attempts per trusted client in a rolling hour. Phase A adds [offline password screening](services/core/src/postgres/java/ng/zubekobo/core/PasswordScreen.java) before hashing and opens these checks through the [customer API](docs/06-Contracts.md#phase-a--customer-access), which is off unless `zubekobo.customers.enabled=true`.

## Project status

| Component | State | Entry point |
|---|---|---|
| Registered accounts | Phases A–I complete and running on the local database. Create account, [Verify](docs/KYC.md) Tiers 1–3, a ten-digit account number, send money within tier limits (each payment approved with your PIN or a passkey), pay simulated electricity bills, savings goals and simulated loans, one statement with print and CSV download, saved recipients, an inbox, Shield risk holds and monthly Insights. Verified over HTTP on disposable PostgreSQL and in Chrome. Needs the [local setup](guides/POSTGRES.md#customer-accounts), rerun after each phase. | [Open ZubeKobo](http://127.0.0.1:8080) |
| PostgreSQL demo wallet | M2 verified locally. The 30-minute Ada and Emeka simulation behind **Try demo**. | [Open wallet](http://127.0.0.1:8080/wallet.html) |
| Standalone teaching wallet | M1 verified locally with JDK 21 | [Open lab](http://127.0.0.1:8068) |
| Command (staff) | Phase F, filters added in phase G. Private owner dashboard at `/command.html` with its own login, authenticator codes, permissions, Tier 3 review and audit. On the local machine the owner is enrolled with review access. | [Open Command](#open-command) |
| Payment simulator | Phase D. Go serves signed requests over pinned TLS on 127.0.0.1:8090 with a durable journal. Java settles or releases registered bill holds exactly once and recovers after a lost reply or provider crash. | [Local service](contracts/provider-v1.md#local-service--phase-d) |
| New customer pages (M5) | All six slices verified locally on 24 December 2026: every customer screen is now in the new design. The ZubeKobo brand in Next.js: homepage with the payday story, create account, sign in, a dashboard built from your real wallet data, send money with review, receipt, safe retry and printable receipts, Verify with the on-device camera step, electricity bills, savings goals, loans, the statement and the inbox. Java serves them from the same address as the API. Other screens open the current pages. | [Open ZubeKobo](http://127.0.0.1:8080) |
| Story v2: homepage and typed Verify | Built and verified on a throwaway database, then applied to your database on 24 December 2026 (backup `zubekobo-20261224-191539.dump` first; verify V5 only adds ten practice-code rows). A new public homepage, "One payday in Abuja": a CSS 3D phone, five selectable payday moments (100k → 90k → 65k → 45k with 20k held → 65k), the product cards, a prewritten Insights example with a table, Shield and the Security Centre, Verify tier cards with an in-page practice walkthrough, common questions and an emerald footer. Sign in and Create account stay in the header at every width; signed-in visitors see Go to dashboard. Inside the app, Verify offers **Enter fictional details** or **Use a sample** at every tier, and the other screens gained short guidance lines. | [Story brief](docs/story/ZubeKobo-Story-Verify-v2.md) · [KYC note](docs/KYC.md) |
| Account numbers (phase H) | Complete and on your database since 24 December 2026: a permanent ten-digit number per wallet, Send by number, Receive with a share card and QR code, scanning. | [Account numbers](#account-numbers-phase-h) |
| Transaction approval (phase I) | Complete and on your database since 24 December 2026 (backup first). Every payment, bill, savings move, loan, repayment and saved recipient needs your six-digit PIN or a passkey. Freeze, sign out everywhere, PIN reset reviewed in Command, Security Centre. | [Approve payments](#approve-payments-with-a-pin-phase-i) |
| Shield and insights (M4) | Complete and on your database since 24 December 2026 (backup first), with live AI switched on. Unusual transfers are held for a person to check (released once or rejected in Command, or cancelled by you), explained in plain words, and a monthly Insights page shows where your money went. AI wording by a small model through OpenRouter, checked against the facts and capped at $0.50. | [Shield and insights](#shield-and-insights-m4) |
| Release checks (M6) | In progress. Dependency and code scans are clean after two fixes, performance targets pass locally, the restore drill passed, and the ZAP baseline found and fixed three issues (passwords in URLs without JavaScript, isolation headers, sessions from refused writes). Every test requirement has a status. | [Release register](docs/M6-Release-Checks.md) |
| Mobile app (M8) | A native Android app, installable as an APK built on the laptop ([M8.9](mobile/README.md#installed-app-and-emulator), checked on the emulator; the owner signed in, made a transaction and paid a bill in the installed app on 25 December 2026) or run in **Expo Go**: practice mode uses fictional sample data with no network calls; connected mode signs in to your own ZubeKobo over USB. M8.1 (24 December 2026): the payday story, checked on a Samsung Galaxy Note 10+; a large-text fix awaits a retest. M8.2 (25 December 2026): practice Create account and Sign in screens. M8.3 (25 December 2026): real app sign-in in Java at `/api/v1/app` (15-minute tokens, rotating 30-day refresh, phones you can revoke) and a connected mode over USB that shows your real wallet; tested on throwaway databases, then applied to your database on 25 December 2026 (backup `zubekobo-20261225-010757.dump` first); your core runs with the app routes on, and connected mode worked on your phone. The app now also shows your real activity, savings goals and monthly insights. M8.4 (25 December 2026): **Send money** and **Pay bills** in the app, approved with your transaction PIN and safe to retry after a lost connection. M8.5–M8.6 (25 December 2026): everything else the website does (Create account, Verify, receipts, savings, loans, recipients, inbox, Security), plus Receive and QR scanning, an optional fingerprint app lock, pull-to-refresh, haptics and sharing; tested on throwaway databases. M8.7 (25 December 2026): dark mode with your approved palette, following the phone or Profile › Appearance; bills now say what each practice meter does (Sample Shop C always fails on purpose) and accept a typed meter number, on the web too. M8.8 (25 December 2026): share a month's statement as a spreadsheet, and the Verify selfie step with your camera (nothing saved or sent). Checked on your phone so far: practice mode, sign-in, Home, Payments, Savings, Insights, Profile, dark mode and bills. | [Run it on your phone](mobile/README.md) · [Mobile plan and results](docs/Mobile.md#m80m81--expo-go-preview-24-december-2026) |
| Hosting | Planned | [Roadmap](docs/10-Roadmap.md) |

Start the selected application before opening its link. The current wallet supports internal transfers from Ada to Emeka, simulated receipts, transaction history and reset. The separate Go simulator supports in-memory tests and [single-writer restart recovery](contracts/provider-v1.md#local-restart-contract) for immediate and delayed outcomes. It has no connection to the wallet. No cloud account, live provider or AI key is required.

New Windows PowerShell sessions on the development machine load GCC through the [PowerShell profile](guides/INSTALLATION.md#keep-gcc-available-in-new-terminals). Run `.\scripts\Test-Go.ps1 -Race` from the repository root.

## Run the persistent wallet

The next database-enabled core startup applies pending migrations through V5. For an existing database, stop old writers and follow the [backup and recovery guide](guides/POSTGRES.md#recovery) first. The browser still supports internal transfers only.

Use **JDK 21**, PowerShell and Docker Desktop with Linux containers. The repository includes the Maven Wrapper. The first run needs access to download dependencies and container images. Open the repository root in VS Code and run the following from its terminal.

```powershell
java -version
.\scripts\Initialize-LocalDb.ps1
docker compose -f infra/compose.yaml up -d --wait db
Set-Location services/core
.\mvnw.cmd -Ppostgres verify
java -jar target/postgres/core-0.0.1-SNAPSHOT.jar --spring.profiles.active=local
```

Open [127.0.0.1:8080/wallet.html](http://127.0.0.1:8080/wallet.html). Use this exact host. The initializer preserves existing local credentials. See [database setup, verification and recovery](guides/POSTGRES.md) before changing credentials, migrations or storage.

1. Review a simulated ₦20,000 transfer from Ada to Emeka. Confirm only after checking the recipient, amount and zero fee.
2. Open the receipt. Ada should have ₦80,000 remaining. **How it works** shows Emeka’s ₦50,000 balance and the paired entries.
3. Reload the page and open the same receipt from **Activity**. The session lasts 30 minutes. Tabs in one browser profile share it.
4. If the outcome is uncertain, use **Retry safely**. Check Activity before starting another payment. Reset starts a fresh simulation.

Stop Java with Ctrl+C. From the repository root, run `docker compose -f infra/compose.yaml stop db` to preserve the named volume. Stop services before disconnecting an external drive.

## Create an account

Registered accounts need a one-time setup of your local database. The script backs the database up first and is safe to run again. Stop the core, then from the repository root:

```powershell
Set-Location services/core
.\mvnw.cmd -Ppostgres verify
Set-Location ../..
.\scripts\Enable-CustomerAccounts.ps1
Set-Location services/core
java -jar target/postgres/core-0.0.1-SNAPSHOT.jar --spring.profiles.active=local --zubekobo.customers.enabled=true
```

Since phase I the core also needs the PIN pepper file: run `.\scripts\New-PinPepper.ps1` once (see [Phase I](guides/POSTGRES.md#phase-i--transaction-approval-done-24-december-2026)).

Open [127.0.0.1:8080](http://127.0.0.1:8080). Choose **Create account** and use a made-up display name, a username of 3–32 letters, numbers or underscores, and a password of at least 15 characters that is not common and does not contain your names. You are signed in to your own wallet with ₦100,000.00. Sign out, then log in again: the same account number and balance return. **Try demo** still opens the Ada and Emeka wallet. See [setup details and recovery](guides/POSTGRES.md#customer-accounts).

### Statement, saved recipients and inbox

**Statement** lists everything that touched your wallet, newest first: the opening credit, transfers, bills, savings and loans. Filter by type, search by name, reference or a naira amount such as 5,000, and pick dates. Transfers and bills open their receipts. Pending, failed and declined items show their status and never change your balance. **Print statement** and **Download CSV** cover the dates you chose, or this month so far, with opening and closing balances. Both say clearly that this is a simulation and not an official bank statement.

Under **Send money**, **Saved recipients** keeps up to 50 account numbers under names you choose; saving one needs your PIN. Pick one and you still review and approve every payment. **Inbox** at the top shows money received, bill results and verification decisions, with a count of unread messages, plus reminders for loan repayments due within seven days. Phase G adds payments V4, verify V4 and command V2, so run the setup script again with the core stopped.

### Send money between accounts

New accounts start **Unverified** and can receive but not send. Choose **Run simulated check** with sample identity A to reach **Tier 1 · Basic**: up to ₦25,000 per payment and ₦50,000 per Lagos day. Samples B and C show rejections. Create a second account in another browser profile, copy its account number from **Receive money**, then **Send money**. Review the recipient's name and amount, approve with your transaction PIN (you create it the first time) and open the receipt. Both accounts see only their own side in their **Statement**. Your limits panel shows what you can still send today. If a reply is lost, **Retry safely** reuses the same request key, so a payment never happens twice.

### Pay a bill

Start the simulator in a second terminal from the repository root with `.\scripts\Start-Pay.ps1`. The first run creates its keys. Then start the core with `--zubekobo.bills.enabled=true` as well. Phase D adds database migrations, so run the setup script again first. In **Pay a bill**, choose a fictional meter. Meter 0001 is paid at once with an unusable simulated token. Meter 0003 fails and releases the hold. Meters 0002 and 0004 stay pending for about five seconds while your money is on hold and counts against today's limit. A pending bill survives logout and simulator restarts, and it is never paid twice.

### Save and borrow

**Savings goals** keep money apart from spending: create a goal, add or withdraw, and watch the progress bar. A goal closes only when empty, and saving never uses your daily payment limit. **Loans** need Tier 2 · Plus: borrow ₦5,000 to ₦100,000 over 1 to 6 months, see every installment and Lagos due date before accepting, receive the money once, then repay any time, oldest installment first. Overpaying is refused and nothing is ever taken automatically. Phase E adds database migrations, so run the setup script again with the core stopped.

### Upgrade your tier

After Tier 1 the same card offers **Tier 2 · Plus** (₦100,000 per payment, ₦200,000 per day). Choose a sample selfie, or **Use my camera**: the picture stays in the page, the camera turns off after capture and only the step name is sent. Sample B shows a rejection. Then **Tier 3 · Enhanced** (₦500,000 and ₦1,000,000): choose a fictional address and a watermarked sample bill. With Command off, a labelled simulated reviewer decides after about 20 seconds. With Command on, a staff member with review access decides in [Command](#open-command). A five-month-old bill or a bill for another address is rejected, and you keep your current tier. Decisions appear as notices, and **Verification history** lists every step. Phase C adds verify V2, so run the setup script again with the core stopped. Phase B adds new database schemas, so run `.\scripts\Enable-CustomerAccounts.ps1` again with the core stopped. It backs up first and skips what already exists.

## The customer pages (M5)

Since 24 December 2026 the ZubeKobo pages at http://127.0.0.1:8080 are the redesigned Next.js pages. The previous pages stay at http://127.0.0.1:8080/classic as a fallback (read-only for money since phase I), and old `/preview/...` links move to the same page at the root. Build the pages once, and again after any change in web/:

```powershell
Set-Location .\web
npm ci          # first time only: installs the pinned packages into web/node_modules
npm run check   # builds web/out and checks it
```

Then start (or restart) the core as usual. The local profile serves web/out at the root (`zubekobo.web.root`); leave it empty to bring the previous pages back at `/`. You get the homepage with the "One payday in Abuja" story, **Create account**, **Sign in**, a dashboard with your balance, allowance, savings, loan and recent activity, and **Send money**: choose a saved recipient or enter an account number, review the name, amount and zero fee, approve with your PIN, and get a receipt you can print or reopen from Recent transfers or your activity. If a reply is lost, **Retry safely** reuses the same request, so it cannot pay twice. **Verification** (from Finish setup or View limits) takes you from Unverified to Tier 3 with sample details: the camera starts only when you press Start, stops after the picture, and the picture is erased when you submit. Tier 3 waits for the simulated reviewer, which runs while Command is off. **Pay bills** reviews the meter, holder and address, then shows a receipt with the simulated token, a pending card that updates by itself while money is on hold, or a plain explanation of a failure or decline, with your bill history beside it. **Savings** creates named goals with an optional date and shows progress and what is left; Add, Withdraw and Close work per goal. **Loans** shows the full Lagos-dated schedule before you accept, then your next repayment, the schedule and Repay with next-installment and everything shortcuts. A money button pressed again after a lost reply repeats the same request, so it cannot move money twice. **Statement** lists every movement newest first with filters, search and Load more, opens receipts and bills, prints a simulated statement and downloads a spreadsheet-safe CSV with your account number. **Inbox** (the bell) shows money received, bill results, verification decisions and loan reminders, with Mark as read. **Saved recipients** are managed on Send money. Every screen is now in the new pages, and since phase I each money action asks for your PIN or a passkey inside its review. See [web/README.md](web/README.md) and the [installation guide](guides/INSTALLATION.md#m5-customer-pages).

## Account numbers (phase H)

Every registered wallet gets one ten-digit **account number**, such as 080 462 5193, that never changes. Share it so other ZubeKobo customers can pay you: **Receive money** on the dashboard shows a card with your name, the number and a QR code made on your device, with Copy and Share. **Send money** takes a number (typed, pasted with or without spaces, chosen from saved recipients, or scanned from someone's QR code), shows the real name behind it, and still needs review and Confirm. Numbers work only inside this simulation. They are not real bank account numbers, and a number alone cannot sign in, read or move money.

Three identifiers, in plain words:

| Name | Example | What it is for | Who sees it |
|---|---|---|---|
| Account number | 080 462 5193 | Your address for receiving money inside ZubeKobo. Safe to share, like a phone number | You, in full. Others see •••• 5193 on receipts and statements |
| Wallet ID and reference | ZK-47ED… and an internal UUID | How the database keeps track of your wallet. Never needed by customers; the older pages still accept the reference | Internal |
| Transaction reference | ZKT-10A3… | Identifies one payment, on its receipt and both statements. Quote it if you ask about a payment | The sender and the recipient |

Your local database was upgraded on 24 December 2026 with a backup first; all 94 wallets got a number. Start the core as usual. The [Phase H upgrade guide](guides/POSTGRES.md#phase-h--account-numbers-done-24-december-2026) keeps the verification and rollback steps.

**Try it in two browsers.** In Chrome, create account A and finish setup (Verification, sample identity A). In a private window (Ctrl+Shift+N), create account B. In B, press **Receive money** and **Copy number**. In A, open **Send money**, paste the number, enter 20,000 and **Review transfer**: you see B's name and •••• plus the last four digits. **Confirm and send.** A now has ₦80,000.00 and B ₦120,000.00, and both see the same transaction reference in Recent activity.

## Approve payments with a PIN (phase I)

**Status: on your database since 24 December 2026.** The [Phase I upgrade guide](guides/POSTGRES.md#phase-i--transaction-approval-done-24-december-2026) keeps the verification and rollback steps.

Every action that moves money or adds a trusted recipient needs your approval in the same step: a **six-digit transaction PIN**, or a **passkey** (Windows Hello, your phone's screen lock or a security key). Nobody gets a default PIN. The first time you try to pay, ZubeKobo asks you to create one after re-entering your password. Approval covers one action only. The next payment asks again, and changing the amount or recipient needs a new review. Receiving money never needs a PIN.

- **Wrong PIN:** nothing is sent. After three wrong tries you get a warning. After five, approvals lock for 15 minutes for the PIN and passkeys alike. After the third lock in one day, a staff PIN reset is needed.
- **Forgot PIN?** Ask for a reset on **Security**. A staff member reviews it in [Command](#open-command) but never sees or sets your PIN. Once it is approved you are signed out everywhere, sign in again, re-enter your password and choose a new PIN.
- **Security** (the shield) shows your PIN, passkeys, where you are signed in, and recent security activity. **Freeze outgoing payments** stops every payment at once while money can still come in. **Unfreeze** needs your password and PIN. **Sign out everywhere** ends every session.
- **Passkeys** work only when you open ZubeKobo at http://localhost:8080, not at 127.0.0.1. ZubeKobo checks every passkey response itself and never receives your fingerprint or face.
- **Shield** quietly notes unusual payments, such as a new recipient or a larger amount than usual. For now it only observes and never blocks.
- The previous pages at `/classic` are **read-only for money**. They explain where to go instead.

**Try it in two browsers.**

1. In Chrome, create account A and finish setup with sample identity A. In a private window (Ctrl+Shift+N), create account B and copy B's account number from **Receive money**. B has no PIN and can still receive.
2. In A, **Send money** to B's number for ₦25,000 and press **Review transfer**. You are asked to **Create your transaction PIN**. Re-enter your password, then choose six digits you don't use anywhere real (simple ones such as 123456 are refused), twice.
3. Review again. Enter a wrong PIN: "That PIN isn't right. Nothing was sent." Both balances stay ₦100,000.00.
4. Enter the right PIN. A shows ₦75,000.00 and B ₦125,000.00, with one matching line in each statement. A second payment asks for the PIN again.
5. Optional, at http://localhost:8080: on **Security**, add a passkey and approve a ₦1,000 payment with it. Cancelling the device prompt sends nothing.
6. On A's **Security**, press **Freeze**. A payment is refused even with the right PIN, and the inbox shows the alert. **Unfreeze** with your password and PIN.

## Shield and insights (M4)

**Status: on your database since 24 December 2026, with live AI on.** Start `.\scripts\Start-Intelligence.ps1` in its own terminal alongside the core. The [M4 upgrade guide](guides/POSTGRES.md#m4--shield-holds-and-insights-done-24-december-2026) keeps the checks and rollback.

**Shield** checks every transfer before any money moves. It looks at:
- how the amount compares with your usual payments
- whether you have paid this person before
- whether this is a new device
- how many payments you made in the last hour
- recent wrong PINs or a PIN reset

A small model trained on fictional data adds a score. If something looks different, the transfer is **held**: nothing leaves your account, the money is set aside, and the screen explains why in plain words, labelled when AI wrote the wording. You can **Cancel** it from the screen or from **Security**. Otherwise a staff member checks it in Command, then **Releases** it (sent exactly once) or **Rejects** it (the money is available again). You get an inbox message either way. If the intelligence service is off, Shield still applies its rules.

**Insights** (in the menu, and from Home) shows the month: money in and out, where it went by category, day by day, and a one-sentence summary. You can step back up to a year. The figures come from your own statement; only totals are ever sent to the AI.

**AI and cost.** The wording comes from Google's gemini-2.5-flash-lite through OpenRouter, using your key from the root `.env`. Every answer is checked against the facts, and a written template is shown instead if it fails. The service refuses to spend more than $0.50 in total or $0.10 a day. Setup and rehearsal used 24 live calls for about $0.0017. See [the installation guide](guides/INSTALLATION.md#m4-intelligence-service).

**Try it in two browsers.**
1. In Chrome, create A, verify with sample identity A and create a PIN. In a private window, create B. Copy B's account number and send B ₦2,000 three times.
2. Create C in another private window and copy C's number.
3. Sign in as A from a different browser, such as Edge (a new device), and send C ₦25,000. You see **Your transfer is waiting for a quick check**, with the reasons. A's money is set aside; C has received nothing.
4. In [Command](#open-command), with `SECURITY_REVIEW`, open **Held transfers** and press **Release transfer**. C receives ₦25,000 once. Or press **Cancel transfer** as A first.
5. Open **Insights** as A.

## Open Command

Command is the private staff side. Nobody can sign up for it. With the core stopped, run `.\scripts\Enable-CustomerAccounts.ps1 -Staff Bootstrap` once. It backs up, provisions, creates the owner and writes a single-use link, valid 24 hours, to `infra/.secrets/command-enrollment.url`. That file is ignored by git. Never paste the link anywhere. Start the core with `--zubekobo.customers.enabled=true --zubekobo.command.enabled=true`, then open the link yourself.

1. Add the key shown to an authenticator app (manual entry, time-based, six digits), then choose a staff username and a password of at least 15 characters.
2. Save the ten recovery codes. They are shown once. A recovery code signs you in only far enough to replace a lost authenticator.
3. Sign in at [Command](http://127.0.0.1:8080/command.html) with your password, then a code. Sessions end after 10 idle minutes or 4 hours.

The owner starts read-only: overview, masked activity and the staff audit. To review Tier 3 applications, grant the permission with `.\scripts\Enable-CustomerAccounts.ps1 -Staff Grant -Permission VERIFY_REVIEW`. Your current session ends and you sign in again. Approving or rejecting asks for a fresh code if your last one is more than five minutes old. To review PIN resets (phase I) and transfers held by Shield (M4), grant `SECURITY_REVIEW` the same way: Command then lists held transfers with their facts and a summary, masked reset requests, Shield's reasons and security activity. Approving a reset needs a fresh code and never shows a PIN. While Command is on, Tier 3 applications wait for a person. With Command off, the labelled simulated reviewer decides as before. Use `-Staff Revoke` to take a permission away and `-Staff Reissue` for a new link before enrollment.

## Start everything and open the mobile app

For the gentle version with every click, follow [How to start ZubeKobo](START-ZUBEKOBO.md). Once the database, core and app are set up, two commands prepare a demo. Start Docker Desktop first, then from the repository root:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\Start-ZubeKobo.ps1
powershell -ExecutionPolicy Bypass -File .\scripts\Open-Android.ps1 -Phone
```

The first starts the database, bill simulator, AI service and core, and skips what is already running. If this copy has no local secrets or built core, add `-Project` and the folder that has them. The second opens the installed app on a USB phone; leave out `-Phone` to use the Android emulator, and add `-Install` after a new build. Command is on, so Tier 3 applications wait for a staff decision. `Stop-ZubeKobo.ps1` stops everything and keeps your data; run it before ejecting an external drive.

The app keeps no accounts of its own. It needs the laptop running and the USB cable for everything except **Explore a payday**; run the second command again after reconnecting. Set up and build the APK with the [installation guide](guides/INSTALLATION.md#installable-android-app-and-emulator-m89). Recording tips are in [mobile/README.md](mobile/README.md#installed-app-and-emulator).

## Run the standalone lab

For the quickest walkthrough, use JDK 21 from the repository root.

```powershell
java scripts/Build.java test
java scripts/Build.java run
```

Visit [127.0.0.1:8068](http://127.0.0.1:8068). Each reload starts a new in-memory wallet. Stop with Ctrl+C. This lab runs independently of PostgreSQL. See the [presentation walkthrough](guides/PRESENT.md).

## Architecture

```text
Browser · HTML, CSS and JavaScript
    │  same-origin HTTP and JSON
    ▼
Spring Boot · sessions, authorization, transfers and receipts
    │  JDBC transactions and Flyway migrations
    ▼
PostgreSQL · accounts, journal entries, audit records and outbox
```

Java owns all financial writes. Amounts use whole kobo. One request key identifies one instruction, so retrying a confirmed transfer can recover the saved decision. A posted payment has equal and opposite entries. A decline cannot create a successful receipt. See [one payment from end to end](docs/implementation.md#trace-one-internal-payment).

| Directory | Contents |
|---|---|
| [services/core](services/core) | Spring Boot API, customer wallet, migrations and tests |
| [services/pay](services/pay) | Go module for deterministic provider simulation |
| [services/intelligence](services/intelligence) | M4 Python service: Shield's risk model, the synthetic experiment and checked AI explanations (loopback only, no database access) |
| [examples/java-lab](examples/java-lab) | Standalone teaching application |
| [infra](infra) | Local Compose configuration and database roles |
| [contracts](contracts) | Public API schemas, including the six customer operations, and the internal provider contract |
| [web](web) | M5 Next.js customer pages, built to static files that Java serves at `/` (previous pages at `/classic`) |
| [mobile](mobile) | M8 Expo app (React Native, TypeScript), installed as an APK or run in Expo Go: practice mode with fixture data, and connected mode to your own ZubeKobo over USB |
| [ZubeKobo-Brand](ZubeKobo-Brand) | Approved brand guide, tokens, SVG assets, concept image and HTML reference |
| [scripts](scripts) | Build, one-step start, Android build and launch, browser verification, database setup and secret checks |

## Verification

Run each command from the directory shown. The [installation guide](guides/INSTALLATION.md) explains which tools you need, how to check existing installations and how to set up VS Code. See [runtime boundaries](guides/STACK.md) for service-specific details.

| Directory | Command | Purpose |
|---|---|---|
| Root | `java scripts/Guard.java` | Limited local pattern check |
| Root | `.\scripts\Scan-Secrets.ps1` | Scan staged changes and history with Gitleaks. Use `-Download` on first setup |
| services/core | `.\mvnw.cmd verify` | Docker-free readiness, route-denial, preview file serving, provider signing and [reply handling](contracts/provider-v1.md#java-reply-handling) tests |
| Repository root | `.\scripts\Test-Go.ps1 -Java` | Compile the Java signer and verify its requests in Go with a temporary key. Requires JDK 21 and Go |
| services/core | `.\mvnw.cmd -Ppostgres verify` | Disposable PostgreSQL tests for migrations, posting, rollback, concurrent reservations and lost-reply recovery across restart |
| Root | `node scripts/core-browser-check.cjs` | [Chrome wallet checks](guides/POSTGRES.md) with the local core running |
| Root | `node scripts/account-browser-check.cjs` | Chrome account journey at 1440, 768 and 360 px with customers enabled. Creates one fictional account per run |
| Root | `node scripts/command-browser-check.cjs` | Phase F with customers and Command enabled and a fresh owner granted VERIFY_REVIEW and SECURITY_REVIEW: enrollment from the link in `ENROLL_FILE`, single-use link, password then code, masked overview, staff Tier 3 approval, a PIN reset approved without seeing a PIN and a new PIN chosen, audit and sign-out. Acts as the authenticator. Use a throwaway database, because the owner can enroll only once |
| Root | `node scripts/web-browser-check.cjs` | M5: the new pages at 360, 768 and 1440 px, story maths, keyboard order, menu, fonts and ₦ glyph, CSP, links, sign-up, dashboard figures against the API, hand-off to the current wallet, loading, offline, sign-out and ended session. Creates one account. Screenshots in build/screens/m5 |
| Root | `node scripts/send-browser-check.cjs` | M5 slice 2: send money in the new pages. Validation, review and edit, receipt and print, a decline, a reply lost after posting (retry pays once), expired review, saved recipient, receipts for both sides and nobody else, 360/768/1440 px. Creates two accounts |
| Root | `node scripts/statement-inbox-web-browser-check.cjs` | M5 slice 6: saved recipients by number, the statement with filters and search, receipts and bills from rows, the printout, a formula-safe CSV, the inbox with unread counts and marking read. Creates two accounts |
| Root | `node scripts/savings-loans-web-browser-check.cjs` | M5 slice 5: loan tier gate, a goal at 20%, withdrawal, close refused then closed, a deposit and a repayment whose replies are lost (each moves money once), a ₦30,000 three-month loan, overpayment refused, repayment to zero, 360/768/1440 px. Creates one account |
| Root | `node scripts/bills-web-browser-check.cjs` | M5 slice 4: bills in the new pages with the real simulator running: paid with token and print, provider failure releasing the hold, decline, pending then paid by itself, a lost reply paying once, history, privacy, 360/768/1440 px. Creates two accounts |
| Root | `node scripts/account-number-browser-check.cjs` | Phase H: account number and Copy, blocked-clipboard fallback, Receive card at three widths, share and cancel, a QR round trip through Chrome's fake camera, a foreign QR refused, ₦20,000 between two customers with both statements. Creates two accounts |
| Root | `node scripts/verify-web-browser-check.cjs` | M5 slice 3: Verify in the new pages with Chrome's fake camera. Tier 1 rejection and approval, camera start, capture, retake and erase, denied-camera fallback, Tier 3 review, history, no image data sent or stored. Core with Command off. Creates two accounts |
| Root | `node scripts/story-verify-browser-check.cjs` | Story v2: homepage at 320, 360, 390, 768 and 1440 px (account entry outside the menu, no overflow, story maths by keyboard, every link, no-script and reduced motion, 200% zoom, the practice walkthrough sends nothing), sign-up to onboarding, Go to dashboard, login error, sign out and Back, then typed Verify through all three tiers with format guidance, a practised failure, masked review and Edit, the camera, the bill preview, reload, and privacy checks. Core with Command off on a **throwaway** database. Screenshots in `build/screens/story` |
| web | `npm run check` | M5: API types from OpenAPI, money unit tests, type check, static build and a check for inline scripts, styles and other-origin URLs |
| mobile | `npm run check` | M8: type check (no output files), money, preview-state, sign-in, records, payment and inbox unit tests, lint and Expo's SDK dependency check. Also `npx.cmd expo export --platform android --output-dir ..\build\mobile-android` to prove the Android bundle builds |
| services/core | `.\mvnw.cmd -Ppostgres "-Dtest=NativeAppHttpTests,NativeMoneyHttpTests,NativeParityHttpTests" test` | M8.3–M8.5: app sign-in, devices, the walls between app and browser routes, PIN-approved money with replays, and every other web feature from the phone, on a throwaway database |
| Root | `node scripts/security-web-browser-check.cjs` | Phase I: PIN asked for before the first payment, simple and mismatched PINs refused, a wrong PIN moving nothing, the right PIN paying once, warning and lock, freeze and unfreeze, sessions in two browsers, sign out everywhere, a PIN reset request, passkeys at localhost with Chrome's virtual authenticator (cancel, missing verification and a bad signature refused by the server), nothing secret in browser storage. Creates three accounts |
| Root | `node scripts/risk-web-browser-check.cjs` | M4: three ₦2,000 payments, then a new device sends ₦25,000 to someone new and Shield holds it (explained, money set aside, recipient unchanged), Cancel frees it, a second hold on Security, Insights totals, bars, day chart with keyboard readout and table, month switching, 360/768/1440 px. Creates three accounts. Works with or without the intelligence service |
| Root | `.\scripts\Start-Intelligence.ps1 -Test` | M4 Python tests: model, the 20 fixed explanation cases, spending caps, signed requests, all with a fake OpenRouter (no cost) |
| Root | `build\m6-tools\k6\...\k6.exe run scripts/perf/demo-transfers.js` and `scripts/perf/transfers.js` | M6 T10 load measurement: demo transfers at 20 users (N03), registered transfers at 10 users with a 1.5 s target (N03a), 5 minutes each. The registered run needs fixtures from `scripts/perf/fixtures.cjs` on a **throwaway** database only. Results are in the [M6 register](docs/M6-Release-Checks.md) |
| Root | `.\scripts\Test-Restore.ps1` | M6 restore drill: restores the newest backup (or `-Backup <file>`) with its role definitions into a throwaway container, checks ledger, owners and schema versions, then removes it. Never touches your database |
| Root | `node scripts/classic-readonly-browser-check.cjs` | Phase I: `/classic` still signs up and verifies, but transfer, saved recipient, savings deposit and bill are refused and explained, and no balance changes. Replaces the retired classic transfer, statement, savings-loans and bill checks. Creates two accounts |
| Root | `node scripts/verify-browser-check.cjs` | Chrome phase C journey with a synthetic fake camera: capture, retake and erase, denied-camera fallback, Tier 2 and 3, simulated review, notices and history. Checks that no request carries image data. Creates two accounts. Takes about two minutes because of the review wait |
| Root | `node scripts/browser-check.cjs` | [Chrome lab checks](guides/CHECKS.md) with the standalone lab running |
| Root | `.\scripts\Test-Go.ps1` | Run Go tests and vet on Windows using installed or portable Go. Also available as **ZubeKobo - Verify Go** in VS Code |
| services/pay | `go test ./...` followed by `go vet ./...` | Go provider contract and static analysis. Run `go test -race ./...` on a supported toolchain |

The default Spring Boot build exposes only [readiness](http://127.0.0.1:8080/health/ready) when launched with `.\mvnw.cmd spring-boot:run`. A 403 at the root is expected. Use the PostgreSQL build and local profile above to see the wallet.

## Working on ZubeKobo

Read [repository instructions](AGENTS.md), the [current handoff](docs/implementation.md#resume-here) and [phase checklist](PHASES.md) before editing. After each completed part or phase, update this README, append verified results to [implementation history](docs/implementation.md) and align affected guides, contracts and tests.

Keep secrets, session data and personal records out of source control and logs. No public release has been verified. Deployment, paid resources and external publication require explicit authorization.

[Learning guide](guides/LEARN.md) · [Requirements](docs/02-SRS.md) · [Testing plan](docs/09-Testing.md) · [Development prompts](prompts/NEXT.md)

**Dr. Anthony Nzubechukwu Anyanwu · ZubeVision Technologies Ltd**
