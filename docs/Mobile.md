# ZubeKobo | Future mobile application

**Planning requirement · 23 December 2026 · M8.0–M8.9 built 24–25 December 2026 · Simulation only**

**Where it stands (25 December 2026).** The app, installed as an APK or run in Expo Go, has a practice mode and a connected mode (USB to your own ZubeKobo) that does everything the website does, with the PIN for every money action, an optional fingerprint app lock and dark mode. The sections below record each step in order, with its acceptance log; what the owner has checked on the phone is marked Pass, the rest Untested. Not built, with reasons: push, phone passkeys and device signing ([M8.5–M8.6](#m85m86--the-whole-website-on-the-phone-and-phone-features-built-25-december-2026)).

The original plan follows. ZubeKobo gets an Android and iOS app built with React Native, Expo and TypeScript, beside the Next.js web app and private ZubeKobo Command. On 24 December 2026 the owner approved starting M8 ahead of the optional M7, with the M6 release checks still open. The first slice, a fixture-only Expo Go preview under [`mobile/`](../mobile/README.md), came first (see [M8.0–M8.1](#m80m81--expo-go-preview-24-december-2026)). Native sign-in, device management and the connected features were then built in M8.3–M8.8, and an installable Android build in [M8.9](#m89--installable-app-and-emulator-25-december-2026). iOS has not been built. This document also makes sure backend work does not block them. The mobile milestone is [M8](10-Roadmap.md#m8--mobile-application).

## What the app must be able to do

A customer signs in on their phone and sees the same wallet, transfers, receipts, savings, bills and loans as on the web. They are one customer with one identity. Each phone is a separately managed device that can be revoked. Biometric unlock and push notifications come later.

## Requirements every phase must respect

1. **One versioned API.** Every customer capability is a documented `/api/v1` JSON route in [openapi.yaml](../contracts/openapi.yaml). The web and mobile apps call the same Java routes. No business rule lives only in a web page.
2. **Java decides everything financial.** Balances, fees, eligibility, authorization, limits and idempotency are enforced by Java and PostgreSQL. A client only displays results and collects input. The client never computes an authoritative balance.
3. **Browser security stays.** Origin checks, CSRF proofs, HttpOnly cookies and same-origin rules remain mandatory for browser routes. Mobile support must never weaken them.
4. **Separate native authentication.** Mobile gets its own sign-in route and its own Spring Security chain. It sends an `Authorization: Bearer` session token, not a cookie. Device registration and app checks replace the browser's Origin and cookie proofs. One customer identity, many sessions: web logins and phone sessions are separate rows that can be revoked independently.
5. **Device management.** A future `identity.customer_device` table records each enrolled phone, its public key for proof-of-possession, last use and revocation. Biometric unlock happens on the phone. It unlocks a device-held key and never sends biometric data to ZubeKobo.
6. **Push notifications.** These are a future outbox consumer. Messages carry no balances or private details, only "You received a payment" and a deep link that requires sign-in.
7. **Shared TypeScript types.** The OpenAPI file must stay accurate enough to generate one TypeScript client used by both Next.js and Expo. Use stable operation IDs, explicit schemas and error codes.
8. **No secrets in apps.** Database credentials, OpenRouter keys, provider signing keys and throttle keys never reach a web or mobile bundle. AI features are Java endpoints that return server-selected evidence.
9. **All existing guarantees hold.** These are integer kobo, balanced journals, idempotency keys, ordered locks, holds kept through uncertainty, ownership checks on every object and append-only audit.

## Decisions in today's code that could cause mobile trouble

Reviewed against the working tree on 23 December 2026.

| Decision | Why it matters for mobile | What to do |
|---|---|---|
| Customer sign-in requires an exact browser `Origin` and a cookie-bound one-use proof ([CustomerPreAuth](../services/core/src/postgres/java/ng/zubekobo/core/CustomerPreAuth.java)) | Native apps send no Origin and should not depend on cookies | Keep it for the web chain. Add a separate native sign-in route in M8 with device enrollment and app attestation. Never relax the web check. |
| Customer sessions are delivered only as cookies | Phones need a header token | The stored session is already an opaque random token kept as a digest, which works as a bearer token. Phase A resolves the token in one place so a mobile chain can read it from a header later. |
| Session lifetime is 30 minutes idle and 12 hours absolute | Right for a browser, poor for a phone app | Keep these for web. Mobile gets device sessions with refresh-token rotation and biometric unlock. Never stretch the web lifetimes. |
| Signup allows 5 attempts per client IP per hour, and login allows 10 per client IP per 10 minutes | Nigerian mobile networks widely use carrier-grade NAT, so many real customers share one IP | Acceptable while local. Before any public or mobile release, combine IP budgets with per-device and per-username budgets and raise the shared-IP ceiling. |
| The Try demo API is tied to the browser (cookie path, Host and Origin checks, tab storage for retry keys) | It should not be reused for the app | Keep the demo web-only. Build mobile only on registered customer routes. |
| Planned Next.js same-origin proxy | Phones cannot use a web proxy | The Java API must be safe to call directly over TLS. It already authorizes every route. Keep CORS off, because native apps do not need it. |
| Client-generated idempotency keys are stored in browser tab storage | A phone can be killed mid-payment | The app must keep a pending key in secure storage until the outcome is known, then check Activity, exactly as the web does. |
| Money is sent as integer kobo JSON numbers | JavaScript numbers are exact only up to 2^53 | ₦90 trillion in kobo is still exact. Keep integers and never send formatted or decimal amounts as authoritative values. |

## Mobile milestone summary

M8 starts after the web customer flows (phases A–E) and M6 release checks. The app reads the same [Verify](KYC.md) tier and daily allowance as the web. Its selfie step uses the device camera locally under the same rules: explicit permission, no upload, no storage and a sample alternative. It adds the Expo project under `mobile/`, a generated API client, native authentication routes, device registry, secure storage, biometric unlock, push delivery and phone-specific tests. Acceptance is planned as [T24](09-Testing.md#expansion-acceptance-catalogue). Installation steps will go in the [installation guide](../guides/INSTALLATION.md) when M8 begins.

## Phase I · transaction approval in the app (plan; PIN approval built in M8.4)

The M8.1 preview has no sign-in and no money actions, so phase 9 of the transaction-security prompt is still documentation only, and no native approval control is shown anywhere. The API is ready: the app sends the same `pin` or `passkey` proof with each money request. Passkeys on Android and iOS need the platform credential managers and an RP ID that is a real domain with associated-domain files (`assetlinks.json`, `apple-app-site-association`), so they wait for a hosted origin (M6). Until then the app should offer the PIN only. Keep the PIN out of secure storage, logs and crash reports: hold it in memory only until the request is sent. Device biometrics may unlock the app, but they must never stand in for the server-verified proof.

## M8.0–M8.1 · Expo Go preview (24 December 2026)

**What it is.** A native Android preview of "One payday in Abuja", built with Expo SDK 58, React Native 0.88 and strict TypeScript in [`mobile/`](../mobile/README.md), from the [M8 kit](m8-claude/). Welcome shows the ZK mark, "Every kobo accounted for." and one action, **Explore a payday**. Five tabs follow: Home (₦65,000.00 available, ₦25,000.00 saved, Tier 1, a ten-digit fictional account number, Hide), Payments (the electricity receipt, a read-only Shield walkthrough and an illustrative transfer review whose **Preview hold** reserves ₦20,000), Savings (the laptop goal at 25%), Insights (a prewritten note on the 25% allocation) and Profile (the sample-data notice, development screen states and **Exit preview**). The figures come from the web story: ₦100,000 opening credit, ₦10,000 electricity, ₦25,000 saved.

**Boundary.** Everything is fixture data in one pure reducer behind one provider (`mobile/src/fixtures`). There are no login inputs, no network calls, no storage, no PIN, no payment engine, no AI and no staff screen. Java, Go, Python, the web app, the database, the firewall and secrets are unchanged. The development screen states (loading, empty, error) are compiled in only for development builds (`__DEV__`), so a release or connected build never shows them.

**Design.** Brand colours and the approved ZK mark (drawn from its SVG paths; icon, adaptive icon and splash rendered from the same paths). Inter, Plus Jakarta Sans and JetBrains Mono ship inside the app from `@expo-google-fonts`; nothing is downloaded at run time. Money is integer kobo, formatted by hand. Account numbers stay ten-digit strings. Touch targets are at least 48 dp, TalkBack labels read naira in words, Hide also hides amounts from TalkBack, font scaling stays on (the tab bar grows with it), safe areas are respected and transitions stop when the phone asks for reduced motion. A hold is always shown as reserved and not sent, never as a debit. Every text and background pair meets WCAG AA (the lowest is muted text on ivory at 5.99:1).

### Results on 24 December 2026 (before the phone run)

| Check | Result |
|---|---|
| `npm run check` in mobile: `tsc --noEmit` (app and tests), 13 unit tests, `expo lint`, `expo install --check` | Pass |
| `npx expo-doctor` | 20/20 checks passed |
| `npx expo export --platform android` to a disposable folder | Pass: one Hermes bundle, 2.8 MB, only the six font weights used |
| Metro in Expo Go mode: the Android manifest (SDK 58.0.0, name ZubeKobo) and the Android development bundle | Pass: 1,461 modules bundled |
| Layout review through the web export in Chrome at 412 × 915 and 360 × 740 (react-native-web, **not phone evidence**) | Pass: one action on Welcome; ₦65,000.00 and ₦25,000.00; balance and shortcuts above the fold with 48 px targets; Hide masks text and labels; three simultaneous taps reserve once; ₦45,000 / ₦20,000 / ₦25,000 shared across tabs; cancel back to ₦65,000; receipt and Back; Exit resets; no sideways scrolling; no request leaves the local server. Development states (loading, empty, error, Retry) pass against live Metro and are absent from the production export |
| No nested Git repository; no file outside `mobile/` and the docs changed | Pass |
| `npm audit` | 7 advisories (5 moderate, 2 high) in transitive packages: `minimatch` and `@expo/fingerprint` in Expo's build tooling, `css-select`, `css-what` and `domutils` in react-native-svg's SVG-text parser, which the app does not use. The only offered fix is a forced, breaking change of the SDK. No untrusted input reaches them in the preview; recheck at the next SDK |

The create-expo-app template also created an empty `mobile/.git`, a Claude plugin setting, editor save actions and starter screens. They were removed before any commit; the template's useful Expo rules moved into [mobile/CLAUDE.md](../mobile/CLAUDE.md).

### Acceptance log

Every check starts untested. Record the phone model and Android version, Expo Go version, Expo SDK (58), Git revision, date, what you saw and Pass, Fail or Blocked.

| Check | Device | Revision | Date | Observed | Result |
|---|---|---|---|---|---|
| Android bundle succeeds; no nested Git repository; no changes to web or backend | Windows build machine | M8.1 commit | 24 Dec 2026 | Export, Metro manifest and bundle as above | Pass (bundling only) |
| Welcome opens without banking services; all tabs work; Back returns predictably | Samsung Galaxy Note 10+ 5G, Android 12, Expo Go (SDK 58.0.0) | 51ef2d8 | Phone run | Welcome correct; all five tabs open with their content; the owner reported the journey working | Pass |
| ₦65,000 available and ₦25,000 saved; Hide also masks from TalkBack | Samsung Galaxy Note 10+ 5G, Android 12, Expo Go (SDK 58.0.0) | 51ef2d8 | Phone run | ₦65,000.00 and ₦25,000.00 shown; Hide turns the amounts and account number into dots. TalkBack not tried | Pass, TalkBack untested |
| Hold and cancel keep totals through rapid taps and tab switches | Samsung Galaxy Note 10+ 5G, Android 12, Expo Go (SDK 58.0.0) | 51ef2d8 | Phone run | Preview hold: ₦45,000.00 available, ₦20,000.00 held, ₦25,000.00 saved, "Hold in place" blocks a second hold; after Cancel hold, Home shows ₦65,000.00 | Pass |
| Profile shows loading, empty and error in development; Retry restores; Exit resets | Samsung Galaxy Note 10+ 5G, Android 12, Expo Go (SDK 58.0.0) | 51ef2d8 | Phone run | Development controls present; the owner reported the states, Retry and Exit working (no screenshots) | Pass (owner's report) |
| No clipped totals or blocked buttons at normal and increased text size | Samsung Galaxy Note 10+ 5G, Android 12, Expo Go (SDK 58.0.0) | 51ef2d8 | Phone run | Normal size: nothing clipped. Largest font: Welcome could not scroll (mark under the status bar, text behind the button, "accounted" split), Home shortcuts and activity rows split words and amounts, and tab labels were cut ("Pay…"). Fixed in the next revision (see below); retest pending | Normal pass; large text failed, fix awaiting retest |
| Screenshots of Welcome, Home, a held transfer and Insights, fictional data only | Samsung Galaxy Note 10+ 5G, Android 12, Expo Go (SDK 58.0.0) | 51ef2d8 | Phone run | All four captured (plus Payments, Savings, Profile and the large-text screens) | Pass |
| Physical-device results recorded separately from bundling and automated tests | Owner's Android phone (model to confirm), Expo Go | 51ef2d8 | Phone run | This table records the phone run apart from the build-machine row | Pass |

**Phone run.** The preview ran in Expo Go on a Samsung Galaxy Note 10+ 5G (Android 12) over Wi-Fi. Every check passed at normal text size except TalkBack, which was not tried. At the largest font size four layouts broke, so the next revision makes Welcome scroll, puts the Home shortcuts in one column and each activity amount under its description when the font scale is 1.3 or more, and lets the two largest heading sizes and the tab labels grow only to a limit (1.3× and 1.5×; tab labels then shrink to fit) while body text keeps scaling fully. That fix passed the automated checks and the normal-size layout review; it still needs a phone retest at the largest font size.

### Expo Go limits

Expo Go is a host app, so some things cannot be judged in it: it shows its own icon and loading screen rather than ZubeKobo's icon and splash, runs a development bundle (slower than a release build) and includes only the native modules it bundles. The icon, adaptive icon and splash are configured in `app.json` and need a standalone build to check. No standalone build exists, and making one with a paid or cloud service needs approval.

### Blocked or still open

- Every phone check above, until the run on your Android phone.
- Standalone build evidence (icon, splash, release performance).
- iOS: no Mac or iPhone has been used.
- M8.2 (authentication screens) has not started. M6 stays open.

### Proposal: the phone talking to the local Spring service over USB (later)

The core listens only on `127.0.0.1:8080`, and it should stay there. Rather than binding it to the Wi-Fi address or opening a tunnel, a later step can use Android's own USB forwarding: with Android platform tools installed (not installed today) and USB debugging switched on, `adb reverse tcp:8080 tcp:8080` makes `127.0.0.1:8080` on the phone reach the laptop's loopback port through the cable. Nothing listens on the network and the firewall is unchanged. The same trick (`adb reverse tcp:8081 tcp:8081` with `npx expo start --localhost`) can also carry Metro if Wi-Fi isolation ever blocks Expo Go.

That only solves transport. The app must not reuse the browser's way of signing in:

- **Sign-in today is browser-only.** `POST /api/v1/customer/preauth` demands an exact browser `Origin` and sets the HttpOnly binding cookie `zk-preauth` (`__Host-zk-preauth` over HTTPS); `POST /customer/login` then sets the HttpOnly `zk_customer` cookie (`__Host-zk-customer` over HTTPS); writes need the `X-CSRF-Token` proof. A native app must not fake an `Origin` header, copy cookies by hand or skip the CSRF proof. Those checks stay exactly as they are for the web.
- **M8.3 needs new Java routes, designed and tested first.** As this document already requires: a separate native sign-in route on its own Spring Security chain, an `Authorization: Bearer` device session (the stored session is already an opaque token kept as a digest), device registration and revocation, refresh-token rotation, native routes that reject cookies and browser proofs, and browser routes that reject bearer tokens (T24). None of these exist yet, and the app will call only routes that are in [openapi.yaml](../contracts/openapi.yaml).
- **Passwords and PINs.** The app never stores a password. A transaction PIN stays in memory until its request is sent, never in secure storage, logs or crash reports. Pending idempotency keys go in secure storage until the outcome is known.
- **Passkeys wait.** Android passkeys need a real RP ID domain with `assetlinks.json`, so they cannot work over loopback or USB. Until a hosted origin exists (M6), the app offers the PIN only.
- **Limits.** Over `adb reverse` the phone's requests arrive from `127.0.0.1`, so they share the laptop's per-IP sign-up and login budgets (5 sign-ups an hour, 10 logins in ten minutes). That is fine for one tester. Per-device budgets come with the native routes.
- **Money.** Java and PostgreSQL keep deciding every balance, limit, hold and approval. The app only shows what Java returns.

## Plan for M8.2 and M8.3 (proposed 25 December 2026)

Written after the phone run, from the backend as it is today. Live sign-in and money actions stay off in the app until the matching Java work is built and verified.

### What the backend offers today

| Route (OpenAPI 1.12.0) | What it needs | Usable from the app? |
|---|---|---|
| `POST /customer/preauth` | An exact browser `Origin`; sets the HttpOnly binding cookie `zk-preauth` and returns a one-use `csrfToken` (five minutes) | No: it is a browser proof |
| `POST /customer/registrations` | `Origin`, the binding cookie and `X-CSRF-Token`; body `requestId`, `username` (3–32 of `A-Z a-z 0-9 _`), `displayName` (1–60), `password` (15–128, screened offline), `simulationAccepted: true`; always answers 202 and never signs in | No |
| `POST /customer/login` | `Origin`, binding cookie, proof; `username`, `password`; same 401 for a wrong password and an unknown username; sets the HttpOnly `zk_customer` cookie and returns `csrfToken`, `idleUntil`, `absoluteUntil` | No |
| `GET /customer/me`, `/customer/limits`, statement, holds, insights and the other reads | The customer session cookie | No: cookie only |
| Money actions | Cookie, `Origin`, `X-CSRF-Token`, an `Idempotency-Key` and an `ApprovalProof` (exactly one of `pin` or `passkey`) | No |

Sessions are opaque random tokens stored only as a digest (`CustomerSessions` resolves them by token), with a 30-minute idle and 12-hour absolute life. That design can serve a bearer token later without changing how sessions are stored.

### M8.2 · sign-in and account screens (mobile only, no backend change) · built, see [the record](#m82--practice-sign-in-built-25-december-2026)

- **Screens.** Welcome gains **Create account** and **Sign in** next to **Explore a payday**. Create account asks for display name, username, password (with its length guidance) and the simulation agreement, exactly as `Registration` does. Sign in asks for username and password. There are also a signed-in home, Sign out, "session ended" and the real error states: one message for a wrong username or password, 429 with its wait time, 503 "sign-in is switched off" and no connection.
- **One interface, practice adapter only.** Screens talk to an `AuthClient` interface. M8.2 ships only a **practice adapter**: no network, clearly labelled "Practice sign-in: nothing is sent and no account is created", accepting any well-formed entry and opening the sample wallet. M8.3 adds the real adapter behind the same interface.
- **Password handling from day one.** `secureTextEntry`, the right autofill hints, no logging, the value cleared as soon as it is submitted or the screen closes, never stored.
- **Checks.** Unit tests that mirror the server's patterns and error codes and prove the practice adapter never calls the network; the layout review; a phone run at normal and largest text (with TalkBack when you are ready).

### M8.3 · native authentication in Java, then the app reads real data

This changes the backend and its security setup, so each step needs your approval, and the database step needs its own approval and a backup.

1. **Contract first (OpenAPI 1.13.0).** A separate native prefix, for example `/api/v1/app/...`, on its own Spring Security chain. It accepts only `Authorization: Bearer`, refuses cookies, `Origin` proofs and CSRF tokens, and the browser chain refuses bearer tokens (T24). The native routes call the same Java services as the web routes, so no business rule is duplicated.
2. **Native sign-in.** `POST /app/sessions` with username, password and a device name returns a short-lived access token, a rotating refresh token and a device ID. Refresh rotates the token, and reusing an old refresh token revokes the whole device. Sign out ends only that device. The existing password checks and lockouts apply unchanged.
3. **Devices.** An additive identity migration for `identity.customer_device` (label, created, last used, revoked) and device sessions kept as digests. A device list and Revoke in the Security Centre on web and phone, and a revoked device is refused on its next call. Proof-of-possession keys and Play Integrity attestation come later, because they need a real app identity.
4. **Limits.** Per-device and per-username budgets next to the per-IP ones, because Nigerian carriers share IPs.
5. **Tests on a throwaway database.** Native routes refuse cookies and browser proofs; browser routes refuse bearer tokens; refresh rotation and reuse detection; revocation; the same balances on web and phone; the existing 155 PostgreSQL tests unchanged.
6. **Your database.** Apply the migration only with your approval and a backup, as with every phase.
7. **App, read-only first.** A TypeScript client generated from the OpenAPI file (as the web app does), tokens in `expo-secure-store`, the server reached over USB with `adb reverse` (Android platform tools to be added to the installation guide first). Real Home, activity, receipts, savings and limits, read-only.
8. **Money later (M8.4).** Transfers and bills with the PIN held in memory only, pending idempotency keys in secure storage until the outcome is known, then a check of Activity, exactly as on the web. Passkeys wait for a hosted domain.

### Decisions for you before M8.3

- The native prefix and token lifetimes (proposed: `/api/v1/app`, 15-minute access tokens, 30-day rotating refresh tokens, sign-in again after 30 days unused).
- Installing Android platform tools for `adb reverse` (free, from Google, about 15 MB, no admin rights needed for the portable zip).

## M8.2 · practice sign-in (built 25 December 2026)

**What changed in the app.** Welcome now offers **Create account** (primary), **Sign in** and **Explore a payday**, with the line "Sign-in is practice only in this version". Create account asks for display name, username, password and the simulation agreement with the server's own limits; Sign in asks for username and password. Success opens the sample wallet greeting the practice account by its display name ("Hi, Tolu") and makes the wallet the only screen, so Back leaves the app rather than reopening a form. Profile shows the practice account and **Sign out**; after signing out, Back does not reopen the wallet. A **You have been signed out** screen covers a session that ends on its own (expiry or revocation once M8.3 exists).

**Boundary.** Screens talk to an `AuthClient` interface (`mobile/src/lib/auth`). The only client is the practice one: no network, no storage, and every screen says "Practice sign-in: nothing is sent and no account is created. Use made-up details and never a real password." It keeps display names chosen during the run in memory, never a password. Passwords are typed into hidden fields with a Show switch and the right autofill hints, are cleared from the screen as soon as they are sent (so a refused attempt needs retyping), and never reach logs or storage. No Java, web, database or contract change.

**Errors.** One message beside the button, in the web app's words: "That username and password did not match", the five password reasons, "Too many attempts. Please wait 9 minutes", "ZubeKobo is busy right now", "We could not reach ZubeKobo", and "Please check the highlighted fields" with each field naming its own problem. In development builds a **Practice outcome** picker on both forms and **Simulate the session ending** on Profile let every one of these be tried on the phone; release builds leave them out.

**Results (25 December 2026, no phone yet).** `npm run check` passed with 20 unit tests (7 new: the field rules against the server schema, the error wording, the practice client never calling the network, never returning the password and reproducing every API error). The Android export built. The browser layout review at 412 × 915 and 360 × 740 passed the M8.1 journey plus sign-up errors, a hidden password field, sign-up to "Hi, Tolu", sign-out, sign-in with a case-insensitive username, Back after sign-out and no outside requests; against live Metro it also passed all six practice outcomes (with the password emptied after each), the session-ended screen and the development controls. Found and fixed while testing: after a refused attempt the message sat at the top of the form, off screen, so it now appears beside the button.

### M8.2 acceptance log

| Check | Device | Result |
|---|---|---|
| Welcome shows three actions, all reachable at normal and largest text | | Untested on a phone |
| Create account: empty form names each problem; a good entry opens "Hi, {name}" | | Untested on a phone |
| Sign in: wrong details, too many attempts, switched off and no connection each show their message, and the password field is empty afterwards | | Untested on a phone |
| Show switch reveals and hides the password; the keyboard moves from field to field | | Untested on a phone |
| Sign out returns to Welcome and Back does not reopen the wallet; session-ended screen offers Sign in | | Untested on a phone |
| TalkBack reads each field's label and error, and the alert when it appears | | Untested (with the M8.1 TalkBack check) |
| Large-text retest of the M8.1 screens | | Untested on a phone |

## M8.3 · app sign-in in Java and connected mode (built 25 December 2026, on your database the same day)

**Decisions (owner, 25 December 2026).** App routes under `/api/v1/app`; 15-minute access tokens; single-use refresh tokens valid for 30 days from their last use; Android platform tools added for `adb reverse`.

**Java.** A new `NativeApi` on its own Spring Security chain (order 7), off unless `zubekobo.app.enabled=true`: sign in (`POST /app/sessions`), refresh, sign out, `GET /app/me` and `/app/limits` (the same Java code as `/customer/me` and `/customer/limits`), and the device list with Revoke. It accepts only `Authorization: Bearer` and refuses Cookie, Origin and X-CSRF-Token headers; every browser route now refuses an `Authorization` header. Sign-in uses the same password check and limits as the web. [Identity V7](../services/core/src/main/resources/db/identity/V7__native_devices.sql) adds devices and refresh tokens additively; an access token is an ordinary `login_session` row linked to its device, so "sign out everywhere", password changes, Security Centre revocation and every read apply to phones. At most five active phones. OpenAPI 1.13.0.

**App.** `src/lib/auth/native.ts` implements the same `AuthClient` interface as the practice client. It is used only when Metro starts with `EXPO_PUBLIC_ZUBEKOBO_API` set to a loopback address; otherwise the app stays in practice mode. The access token lives in memory and the refresh token in `expo-secure-store`; refreshes are serialized so the same refresh token is never sent twice; an ended session lands on "You have been signed out". In connected mode Welcome offers Sign in (accounts are created on the web), Home shows the real available balance, what is left to send today, the tier and the account number, and Profile lists the phones with Sign out for each other phone. The other tabs still show the sample story, labelled as such. Types come from the contract (`npm run types`, openapi-typescript 7.13.0 through npx, because it does not yet support TypeScript 6).

**Results (25 December 2026, throwaway databases only).** NativeAppHttpTests (9, new) pass: the same wallet on web and phone, the token lifetimes, browser credentials refused on app routes and bearer tokens refused on browser routes, wrong passwords and odd device names, rotation with reuse ending the device, revocation from the app and from the web Security Centre while the web login continues, sign-out everywhere and on the phone, the five-phone limit, and no token stored as issued. The whole PostgreSQL suite: 164 tests; the 15 that hard-coded six identity migrations were updated for V7 and pass. Default build 15, web check (15 pages), mobile `npm run check` with 28 unit tests (8 new for the native client), the Android export in both modes and the practice journey in Chrome all pass. Platform tools r37.0.4 checksum verified.

**On your database (25 December 2026, with approval).** Backup `zubekobo-20261225-010757.dump` first; 1 migration applied; identity at V7, no ledger issues, 198 customers. The core runs the M8.3 build with `--zubekobo.app.enabled=true`. Read-only checks: app routes answer 401 without a valid token and 403 with a cookie, browser routes refuse a bearer token, the homepage and web sign-in behave as before.

**Not done.** Connected mode has not been tried on the phone yet. App registration, the rest of the connected screens (activity, savings, insights), per-device sign-in limits, a device list in the web Security Centre (phones already appear in its session list) and money actions (M8.4) remain.

### M8.3 acceptance log (phone)

| Check | Device | Result |
|---|---|---|
| `adb devices` lists the phone; both `adb reverse` commands succeed | Galaxy Note 10+, Android 12, Expo Go SDK 58, USB | Pass (phone listed as `device`; ports 8080 and 8081 reversed) |
| Connected Welcome offers Sign in; signing in with a web account shows the real wallet | Galaxy Note 10+, Android 12, Expo Go SDK 58, USB | Pass: the owner's account showed its display name, Tier 3, the available balance, what is left to send today and the ten-digit account number |
| Reopening the app stays signed in; Sign out returns to Welcome | Galaxy Note 10+, Android 12, Expo Go SDK 58, USB | Owner reported the journey working; not separately recorded |
| Revoking the phone from the web Security Centre or "sign out everywhere" sends the app to "You have been signed out" | | Untested |
| A wrong password shows "That username and password did not match" | | Untested |
| No warnings during sign-in | Galaxy Note 10+, Android 12, Expo Go SDK 58, USB | Pass after a fix: a development-only warning "The action 'POP_TO_TOP' was not handled by any navigator" appeared after signing in, because Welcome (still underneath) navigated to the wallet as well as the Sign in screen. Welcome now redirects only once, for a sign-in restored at launch. The owner's retest on the phone signed in again with no warning |

## M8.3 · your real activity, savings and insights (25 December 2026)

**Java.** Three more read-only app routes, each calling the same Java code as its web twin: `GET /app/statement` (the same filters and paging: `group`, `q`, `from`, `to`, `limit`, `cursor`), `GET /app/savings` and `GET /app/insights` (`month`, this month or up to 12 months back, with the cached checked summary). `CustomerApi` now checks those parameters in shared methods (`statementFor`, `insightsFor`, `goalsFor`) used by both routes. Only these two app routes accept query parameters. OpenAPI 1.14.0; the statement page became the named schema `StatementPage` (no change for the web).

**App (connected mode).** Home shows the wallet, shortcuts to Activity, Savings and Insights, and the five latest real statement lines. The Payments tab becomes **Activity**: the real statement, 20 lines at a time with "Show older activity", plus the Shield explainer; the illustrative hold stays in practice mode so it can never look like a real payment. Savings lists the real goals with Java's progress. Insights shows money in and out, the change from the month before, spending by category with bars and amounts, and the summary labelled as checked AI wording or ZubeKobo's own template, with Earlier and Later month. A line that did not post (pending, declined or failed) is shown in amber and never as a debit. Times are Lagos time (UTC+1). Viewing a month whose summary is not cached may trigger one checked AI call, exactly as the web Insights page does, within the existing spending caps.

**Results.** NativeAppHttpTests 10/10 (new: activity, savings and insights equal the web's exact JSON after a goal and a deposit; bad parameters refused the same way; nothing answers after sign-out). PostgreSQL suite 165/0. Web check passed with the regenerated types. Mobile `npm run check` with 33 unit tests (new: the records helpers and query strings), the Android export and the practice journey in Chrome pass. Your core was rebuilt and restarted with the same settings (no database change); the new routes answer 401 without a token.

### Connected records acceptance log (phone)

| Check | Result |
|---|---|
| Home shows the five latest lines matching the web statement | Untested |
| Activity shows the full statement and "Show older activity" pages back | Untested |
| Savings shows the same goals and percentages as the web | Untested |
| Insights shows the same month as the web; Earlier month works | Untested |


## M8.4 · money with the PIN (built 25 December 2026)

**Decisions taken while building (tell me if you want any changed).** The phone approves with the **transaction PIN only**: passkeys are bound to the website's origin and wait for a hosted domain. Creating, changing or resetting the PIN, freezing and unfreezing stay on the website (the app says where). M8.4 covers **transfers to ZubeKobo account numbers and electricity bills**; saved recipients are shown (read-only) to fill in a number. Savings deposits and withdrawals, loans and saving a recipient are not in the app yet.

**Java (no database change).** Seven app routes, each calling the same Java method as its web twin, which the web routes now call too, so no rule exists twice: `POST /app/transfer-intents` and `/app/transfer-intents/{id}/confirm`, `GET /app/billers`, `POST /app/bill-intents` and `/app/bill-intents/{id}/confirm`, `GET /app/bills/{id}` and `GET /app/beneficiaries`. A confirmation needs one `Idempotency-Key` and a body of exactly `{"pin": "......"}`: no key, no body, a passkey or an extra field is refused before the PIN is checked. Then the same order as the web: approval (wrong-PIN count, the 15-minute lock, freeze), Shield, limits and funds, the ledger. A repeated key answers with the first outcome (200) and moves nothing; a new key on a used review is 409. Two small hardenings for both web and app: a malformed key and switched-off bills are now refused before the PIN is checked, so they can never cost a PIN attempt. OpenAPI 1.15.0 names the shared shapes (`TransferIntentRequest`, `BillIntentRequest`, `BillCatalogue`, `BillReview`, `BeneficiaryList`, `AppPinProof`); the web's types are unchanged in meaning.

**App (connected mode).** Home gains **Send money** and **Pay bills**; the Activity tab shows both buttons above the statement. Send: saved recipients as buttons, the account number and amount, a server review showing the recipient's name and masked account, fee and total, then the PIN. Pay bills: the fictional meters, the amount, a review with holder, biller, meter and address, then the PIN; a pending bill updates itself every 3 seconds for a minute. Results use the web's words: successful, held for a quick check by Shield (money reserved, not sent), declined with the reason and "No money moved", pending or failed with the hold released. Refusals say "Nothing was sent", with the tries left, the lock time in Lagos time, or "Create your transaction PIN first, in Security on the website".

**Never paying twice.** Before a confirmation leaves the phone, its review and a fresh random key (from `expo-crypto`) are saved in secure storage (`zubekobo.pending`). Only a definite answer from Java removes them. If no answer arrives (no connection, a 30-second timeout, a server error) the screen says "Checking your payment. Please don't send again" and offers **Retry with my PIN**, which sends the same key: Java answers with the first outcome if the payment went through, or with "review expired" if it never did. If the app is closed, Send and Pay bills open on **Check your last payment** instead of a new form, with Retry, Check Activity and "I've checked. Forget this reminder". The PIN is never stored: it lives in the form until Approve, is cleared at once, and screenshots are blocked while it can be typed (`expo-screen-capture`, Android).

**Results (25 December 2026, throwaway databases and a browser only).** NativeMoneyHttpTests 4/4 (new): a phone transfer needs exactly one key and a PIN body, a wrong PIN counts and sends nothing, the right PIN posts once and a replay returns the same receipt, the web sees the same receipt and statement, a new key on a used review is 409; unknown and own account numbers, an over-balance decline and a frozen account behave as on the web; a customer without a PIN gets 428; a phone bill pays once with the PIN, its receipt and the catalogue and saved recipients equal the web's. NativeAppHttpTests 10/10 unchanged. Mobile `npm run check` with 43 unit tests (10 new: amounts in naira to kobo, account numbers, the refusal and decline wording, which answers settle a confirmation, the stored reminder, version 4 keys, and the client's key, PIN body, lost reply, timeout, token renewal and ended session). Web check passed with the regenerated types. Android export (2.9 MB) and the practice journey in Chrome at 412 × 915 and 360 × 740 pass. PostgreSQL suite 169/0.

**On your laptop.** The core was restarted on the M8.4 build with the same settings (no database change). Read-only checks only: the new routes answer 401 without a token and 403 with a browser cookie; the homepage answers 200. No payment was made.

**Not done.** No payment has been made from the phone yet. Savings, loans and recipients in the app, biometric unlock, push, app registration and per-device limits remain.

### M8.4 acceptance log (phone)

| Check | Result |
|---|---|
| Send money: review shows the right name; a wrong PIN says how many tries are left and sends nothing | Untested |
| Send money: the right PIN shows "Transfer successful"; Activity and the web show it once | Untested |
| Pay bills: a meter, an amount and the PIN show "Bill paid" with the simulated token | Untested |
| Cut the link before Approve (`adb reverse --remove tcp:8080`; airplane mode does not cut USB): "Checking your payment"; restore it (`adb reverse tcp:8080 tcp:8080`) and Retry: one answer, paid once | Untested |
| Close the app while "Checking your payment" shows: reopening Send shows "Check your last payment" | Untested |
| A screenshot is blocked while the PIN field is on screen | Untested |

## M8.5–M8.6 · the whole website on the phone, and phone features (built 25 December 2026)

**Request.** "Everything that works on the web app should also work on the mobile app, if it is okay and ideal there", with ChatGPT's research on navigation, the Home screen and phone features, built only with free technology and tailored to ZubeKobo.

**The research, tailored.**

| Research item | Decision | How |
|---|---|---|
| Five tabs: Home, Payments, Savings, Insights, Profile; Loans from Home; Security and KYC from Profile | Built | The connected Payments tab is now a hub; Loans is a Home shortcut; Verify, Security, Inbox, Loans, saved recipients and Receive are in Profile |
| Home: greeting, avatar, bell, balance with hide/show, account number with copy, tier, Send, Receive, Pay bills, Savings, Loans, QR scanner, AI insight card, recent activity, Shield alerts | Built | `ConnectedHome`: unread count on the bell, a fade when hiding (none with reduced motion), copy with `expo-clipboard`, Shield checks waiting, this month's checked insight |
| Biometric app unlock, automatic locking, re-authentication after inactivity | Built (fingerprint; face where Android allows it) | `expo-local-authentication`, off until you turn it on in Profile. Locks when an earlier sign-in is resumed at launch, after a minute away and after five minutes without a touch. "Sign out instead" always works. It never approves anything; the 15-minute token still applies |
| Six-digit transaction PIN | Built (M8.4, now for every action) | Savings, loans, saved recipients and unfreezing too, plus creating and changing the PIN on the phone after the password check |
| Passkeys on the phone; device-protected transaction signing | Not built | Passkeys need a hosted domain linked to the app (Android asset links), and device signing needs a standalone build with keystore code and a server design. Neither works in Expo Go or on a laptop-only server. Passkeys keep working on the website |
| Native QR payments: scan, resolve, confirm the name, amount, authorize | Built | `expo-camera` reads only the web's exact `ZK1:NGN:<number>` code; it fills the number, then the usual review shows the name and the PIN approves. Receive shows your own code (the web's generator, `qrcode-generator`) |
| Push notifications (money received, reminders, alerts) | Not built as push | Expo Go on Android no longer receives remote push (since SDK 53), and a push service needs a server the internet can reach. Built instead: the same messages in the in-app **Inbox** with an unread badge on the bell |
| Pull-to-refresh, haptic feedback, receipt sharing | Built | Pull down on Home, Payments, Verify, Inbox, Loans, Security and recipients; a short buzz on success, failure and taps (`expo-haptics`); Share a receipt or your account details as text that says it is simulated |
| Dark mode | Not built at first; built in M8.7 | The palette was proposed and approved, then built: see [M8.7](#m87--dark-mode-built-25-december-2026) |
| Animated balance visibility | Built | A short fade when hiding or showing |
| Splash screen and app icon | Already made (M8.1) | Expo Go shows its own; yours appear in the installed app since [M8.9](#m89--installable-app-and-emulator-25-december-2026) |
| Offline and connection-error screens | Built | Every connected screen shows a clear "could not load" card with Retry, and pull-to-refresh; payments never guess (M8.4) |

**The rest of the website, on the phone.** Create account (no browser proof needed; the same rules and budget), Verify with typed fictional details for every tier (sample portraits for the selfie step; the camera selfie stays on the website), receipts for each transfer, held transfers with Cancel, saved recipients (add with the PIN, remove), savings goals (create, add, withdraw, history, close), loans (quote, accept, repay), the inbox, and the Security Centre (create or change the PIN, freeze, unfreeze, PIN reset request, end sessions, sign out everywhere, recent security activity).

**Java (no database change).** The app routes check the phone's bearer token, then hand the request to the website's own handler with the session attached (`CustomerApi.APP_TOKEN`, a request attribute a client cannot set). So the answers, checks and limits are the website's exactly, with no second copy of any rule. Approvals from the phone accept the PIN only; a passkey proof is refused. Registration from the app has the web's fields, screening, per-address budget and generic answer without the browser's pre-authentication proof, which exists to stop cross-site forms and cannot apply to routes that refuse Cookie and Origin headers. OpenAPI 1.16.0 adds 34 app routes generated from their `/customer` twins.

**Results (25 December 2026, throwaway databases and a browser only).** NativeParityHttpTests 3/3 (new): an account made on the phone signs in, is refused a PIN until the password is re-entered, sets one and passes Verify with the same status and history as the web; savings (with a replayed deposit), loans, recipients (save needs the PIN), payments, holds, the statement period and the inbox all match the web, a passkey proof is refused and odd query strings are refused; freeze, unfreeze with password and PIN, PIN change, browser credentials refused, and sign out everywhere ending the phone and the web login. NativeAppHttpTests 10/10 and NativeMoneyHttpTests 4/4. PostgreSQL suite 172/0 and the web check pass. Your core was restarted on this build (no database change); read-only checks only. Mobile `npm run check` with 46 unit tests (new: action answers, QR format, sharing text, inbox wording). Android export (3.1 MB) and the practice journey in Chrome pass.

**New free packages (Expo SDK 58 set, all bundled in Expo Go).** `expo-camera` ~58.0.15, `expo-local-authentication` ~58.0.3, `expo-haptics` ~58.0.8, `expo-clipboard` ~58.0.4 and `qrcode-generator` 2.0.4 (the web's QR generator). No paid service.

### M8.5–M8.6 acceptance log (phone)

| Check | Result |
|---|---|
| Create account in the app, then Verify Tier 1 with Demo-Amara and ZK-NIN-4826 | Untested |
| Security: create or change the PIN after the password; freeze and unfreeze | Untested |
| Receive shows the QR; another phone (or the web) scans it; Scan fills Send with the number | Untested |
| Savings: create a goal, add and withdraw with the PIN; Loans: quote, accept, repay | Untested |
| Inbox and bell count; a transfer receipt shares as text | Untested |
| App lock: turn on in Profile, leave the app for a minute, come back: fingerprint asked; "Sign out instead" works | Untested |
| Pull-to-refresh, haptics and the hide fade feel right; large text still fits | Untested |

## M8.7 · dark mode (built 25 December 2026)

**Decision (owner, 25 December 2026).** The proposed palette was approved: deep ink surfaces, ivory type and restrained lime, as the brand guide asks. Lime keeps its colour but appears only on primary buttons, progress and the tier pill, always with dark text.

| Role | Light | Dark | Contrast in dark |
|---|---|---|---|
| Screen | `#FAF8F2` | `#071F1B` | — |
| Card, tab bar | `#FFFFFF` | `#0D2A24` | — |
| Inputs, review rows | `#FAF8F2` | `#143630` | — |
| Text | `#082F29` | `#F3F0E8` | 13.4 : 1 on cards |
| Muted text | `#49655D` | `#A8BCB4` | 7.7 : 1 |
| Icons, links, quiet buttons | `#063F36` | `#B7E86A` | 10.8 : 1 |
| Wallet card, Welcome, lock screen | `#063F36` | `#0B4A3F` | ivory text 8.9 : 1 |
| Lime (dark text on it) | `#C1F446` | `#C1F446` | 11.3 : 1 |
| Selected / success | `#EAF7C8` | `#22401D` | 10.1 : 1 |
| Field outline | `#D4E1D9` | `#6B9185` | 4.4 : 1 |
| Warning | `#854300` on `#FFF4E5` | `#F5B969` on `#3A2A12` | 7.9 : 1 |
| Error | `#A52B33` on `#FCECEE` | `#F49A9F` on `#3E1C21` | 7.2 : 1 |
| Focus | `#2069BE` | `#8CB8F2` | 7.5 : 1 |

**How it works.** `src/theme/palettes.ts` holds both palettes by role (screen, card, raised, text, accent, wallet, on-lime and so on); `ThemeProvider` picks one from the phone's setting or the choice in **Profile › Appearance** (Phone setting, Light, Dark; kept on the phone). Every component builds its styles from the active palette (`useStyles(makeStyles)`, cached per palette), so switching is instant with no restart. The status bar, headers, tab bar and the window behind the app follow it; `app.json` now asks for `automatic`. The QR code stays dark on white in both modes so any scanner reads it, and the brand mark keeps its drawn colours. Places where one old colour served two roles were separated: text on lime now uses the always-dark `onLime`, and the wallet surface uses `wallet` and `onWallet`.

**Results (25 December 2026, browser only).** Mobile `npm run check` (46 unit tests, lint) and the Android export (3.2 MB) pass. The practice journey passes in Chrome at 412 × 915 and 360 × 740 in light and in dark with no outside requests; the screenshots show light unchanged and dark as approved. Connected screens use the same tokens but cannot be opened in a browser (the app routes refuse browser requests), so they wait for the phone.

### Dark mode acceptance log (phone)

| Check | Result |
|---|---|
| With Android's dark theme on, the app opens dark; Profile › Appearance switches at once | Pass for the Profile choice (owner, Galaxy Note 10+, Expo Go, 25 Dec 2026: Dark selected, the app switched); Android's own dark theme not separately recorded |
| Every connected screen is readable in dark (Home, Payments, Send with PIN, Bills, Savings, Loans, Verify, Inbox, Security, lock screen) | Pass for Home, Payments, Savings, Insights and Profile (owner's screenshots, connected mode: Tier 3 wallet, inbox badge, recent transfers, a savings goal, the month's insights); Send with PIN, Bills, Loans, Verify, Inbox, Security and the lock screen not yet shown. Found and fixed the same day: Profile showed the development screen-state controls in connected mode (now practice mode only), and Savings showed the target date as 2027-08-31 (now "31 Aug 2027"; loan dates too) |
| Large text still fits in dark | Untested |

## M8.7 · bills explained, typed meters and a branded start (25 December 2026)

**What the owner saw.** Bill payments "do not go" on the phone and on the web, whatever the amount; and the app opens on a plain white screen that says only "ZubeKobo".

**Cause.** Payments work. The four fictional meters are fixed practice scenarios seeded by payments V2, and neither the app nor the website said so: Sample Household A pays at once, B is pending then pays, **Sample Shop C always fails** (to show the hold being released) and D is pending then fails. The local database shows the owner's failed bills were all on Shop C (₦6,000 and ₦5,000 today, ₦1,000 on 24 December) while every bill on A and B posted. The phone also wrongly said "This is the answer to your earlier request" on a first attempt, because Java answers 200 both for a replay and for a refused bill.

**Fixed (app and web).** Each meter now says what it does ("Practice meter: always fails, so you can see the money come back"). A new **Type a meter number** choice accepts `ZKM-1000-0001` in any spacing or case; Java looks it up and the review shows the holder before the PIN, and an unknown number says "We couldn't find that meter. ZubeKobo uses fictional meters only". The replay sentence now appears only after a retry of an unanswered confirmation.

**The white launch screen.** That screen belongs to Expo Go, which downloads the app's code first; Expo's documentation says that from SDK 52 Expo Go shows the app icon instead of the app's own splash, and offers no setting for it. The emerald splash with the ZK mark appears in an installed (standalone) build. What the app controls is fixed: it now draws its own emerald screen with the ZK mark as soon as the code runs, and releases Expo Go's screen at once instead of waiting for the saved sign-in check over USB.

**Results.** Mobile check with 48 unit tests (new: typed meters and the meter notes), lint, the practice journey in Chrome; web tests (16, new: typed meters) and the web export check. No Java, contract or database change; the core serves the rebuilt website without a restart.

| Check on the phone | Result |
|---|---|
| Each meter shows what it does; Household A pays at once | Pass (owner, Galaxy Note 10+, Expo Go, 25 Dec 2026: "bills work now") |
| Type `zkm 1000 0001`: the review shows Sample Household A; `12345678901` says the meter wasn't found | Untested |
| A first failed bill on Shop C no longer says "the answer to your earlier request" | Untested |
| Starting the app: after Expo Go's own loading screen, an emerald screen with the ZK mark, then Home | Untested |

## M8.8 · share statement and the camera selfie (25 December 2026)

**Request.** "Build share statement and the verify camera step", the two web features the app still lacked.

**Share statement.** A card at the foot of the Payments tab: pick a month (this one and up to 12 back) and tap **Share statement**. The app asks Java for that period (`GET /app/statement/period`, the web's own handler), builds the same spreadsheet-safe CSV as the web's download (`src/lib/csv.ts`, copied with its tests: formulas neutralised, the account number's leading zero kept, no internal wallet reference, "ZubeKobo simulated statement. Not an official bank statement" on top), writes it to the app's cache and opens Android's share sheet (`expo-sharing`, `expo-file-system`); the file is deleted afterwards. This month runs to today in Lagos, because the server refuses future dates.

**Camera selfie in Verify.** Tier 2's selfie step now offers **Use my camera · nothing leaves this phone** beside the two sample portraits. The front camera's preview appears; **Take picture** only freezes it (no photo file is made, nothing is saved or sent) and **Retake** starts it again. ZubeKobo receives the choice `CAMERA`, as from the web, never an image; no face matching takes place. Submitting without taking the picture asks for it first.

**Results.** Mobile check with 51 unit tests (new: the CSV rules, month ranges), lint, Expo's dependency check, the Android export (3.2 MB) and the practice journey in Chrome pass. Two free packages from the Expo SDK 58 set, both in Expo Go: `expo-sharing` ~58.0.25 and `expo-file-system` ~58.0.18. No Java, web, contract or database change.

| Check on the phone | Result |
|---|---|
| Payments › Share statement for this month opens the share sheet; the file opens in a spreadsheet app with the right lines | Pass (owner, Galaxy Note 10+, Expo Go, 25 Dec 2026: "share statement, it works"; which app opened the file not recorded) |
| Earlier month works; Later stops at this month | Untested |
| Verify Tier 2 with the camera: preview, Take picture freezes it, Retake works, submitting approves | Not yet seen: the owner's new account (25 Dec 2026, 12:22–12:23) reached Tier 2 with a sample portrait (the record shows `DEMO-TYPEDSELFIE-02`), because the camera appeared only after tapping its option, and the owner found the page hard to follow. Reworked the same day (below); retested with another new account: Pass (owner, Galaxy Note 10+, Expo Go, 25 Dec 2026: "the camera, it works") |

**Verify made clearer (25 December 2026).** The screen now opens with the tier ladder (Unverified, then Tier 1, 2 and 3), each with what it unlocks (the limits from policy version 1), a check on the tiers you have and "you are here" and "next" labels. The next tier's form says what you'll need, offers **Fill in practice examples** (the fixed practice codes, never a real ID), and is split into numbered steps: for Tier 2, "1. Practice ID" (document type and code) and "2. Selfie", where **the camera is now chosen by default** with the sample portraits one tap away. Mobile check (51 tests) and lint pass.

## M8.9 · installable app and emulator (25 December 2026)

**Request.** A real installable app with its own icon and the emerald splash, without Expo Go or Metro, with the same data over USB, plus an emulator for recording a demo.

**Built.** `scripts/Build-Android.ps1` generates the native project and builds an APK on the laptop for phones (arm64) and the emulator (x86_64). `scripts/Open-Android.ps1` starts the emulator or finds the phone, installs, links port 8080 and opens the app. The package is `ng.zubekobo.app`. The connected address is fixed at build time to `http://127.0.0.1:8080`. A small config plugin allows plain http to loopback only, and three unneeded permissions (draw over other apps, read and write shared storage) are removed. No app screen, Java, contract or database change.

**Problem found.** The first build failed after 78 minutes on Windows' 260-character path limit in `react-native-gesture-handler`. Expo sets CMake's object path limit to 1024; `expo.android.cmakeObjectPathMax=240` lets CMake shorten names. The second build passed in 47 minutes.

**Limits.** Signed with the public development key: for the owner's devices only, not for sharing or the Play Store. The emulator is slow for several minutes after a cold start on the two-core laptop.

| Check | Result |
|---|---|
| APK 66.5 MB, version 0.1.0, both processor types, removed permissions absent | Pass |
| Emulator (Pixel 7, Android 14): installs, ZK icon, emerald splash, first screen | Pass |
| Emulator: a made-up sign-in returns Java's "did not match" answer | Pass |
| Installed app: sign in to a local account, make a transaction and pay a bill | Pass (owner, 25 Dec 2026: "i made transaction and paid bill and they worked well"; on the phone, and also tested on the emulator) |
| Installed app: camera, QR and app lock | Untested |
| Galaxy Note 10+: install and open over USB | Pass (icon and splash on the phone not separately reported) |
