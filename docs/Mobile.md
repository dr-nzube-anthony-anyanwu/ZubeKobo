# ZubeKobo | Future mobile application

**Planning requirement · 23 December 2026 · Simulation only · Nothing to install yet**

ZubeKobo will later have an Android and iOS app built with React Native, Expo and TypeScript. It will sit beside the Next.js web app and private ZubeKobo Command. **Do not build the app or install React Native or Expo yet.** This document makes sure today's backend work does not block it. The mobile milestone is [M8](10-Roadmap.md#m8--mobile-application).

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

## Phase I · transaction approval in the app (not built)

There is no React Native app yet, so phase 9 of the transaction-security prompt is documentation only, and no native control is shown anywhere. The API is ready: the app sends the same `pin` or `passkey` proof with each money request. Passkeys on Android and iOS need the platform credential managers and an RP ID that is a real domain with associated-domain files (`assetlinks.json`, `apple-app-site-association`), so they wait for a hosted origin (M6). Until then the app should offer the PIN only. Keep the PIN out of secure storage, logs and crash reports: hold it in memory only until the request is sent. Device biometrics may unlock the app, but they must never stand in for the server-verified proof.
