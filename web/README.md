# ZubeKobo web (M5)

The new customer pages, built with Next.js 16 (Pages Router), React 19, TypeScript and Tailwind CSS 4, in the ZubeKobo brand (see [ZubeKobo-Brand](../ZubeKobo-Brand/ZubeKobo-Brand.md)). All six slices are done: the homepage (rebuilt for Story v2, "One payday in Abuja"), sign-up, sign-in, the dashboard, send money with saved recipients, receipts, Verify, bills, savings, loans, the statement and the inbox. Bills say what each fictional practice meter does (`src/lib/meters.ts`; Sample Shop C always fails on purpose) and accept a typed meter number, which Java looks up before the PIN. Since 24 December 2026 they are served at `/`; the previous pages are at `/classic`.

## How it runs

`npm run build` writes a static export to `out/`. Java serves those files at http://127.0.0.1:8080 when `zubekobo.web.root` points at the folder, as the local profile does. The pages call `/api/v1/customer/...` on the same origin, so the existing HttpOnly cookies, exact Origin check, CSRF proof and Content-Security-Policy apply unchanged. There is no Node server, proxy or server-side code at run time, and no route that the current pages cannot already reach.

| Rule | Where it is enforced |
|---|---|
| Java is the only writer of money and decides every outcome | `src/lib/api.ts` only calls the API and shows replies |
| Types come from the contract | `npm run types` generates `src/lib/openapi.d.ts` from [contracts/openapi.yaml](../contracts/openapi.yaml) |
| `script-src 'self'` and `style-src 'self'` with no exceptions | `scripts/externalize-inline.mjs` moves Turbopack's one inline bootstrap into a same-origin file; `scripts/check-export.mjs` fails the build on any inline script, `<style>`, style attribute or other-origin URL |
| Homepage figures are an example, never customer data | `src/lib/story.ts`, computed so the payday story always adds up (with tests) |
| Verify practice values are fictional and never stored | `src/lib/practice.ts` checks formats and masks codes in the browser; Java checks them again and keeps only an allowlisted fixture code |
| No font CDN, analytics or third-party script | Fonts come from pinned Fontsource packages and ship with the export |

## Commands (run in this folder)

| Command | What it does |
|---|---|
| `npm ci` | Install the exact pinned versions from package-lock.json (first time, or after a pull) |
| `npm run check` | Regenerate API types, run the unit tests, type-check and build, then check the export. Java reads web/out directly, so a refresh shows the new build |
| `npm test` | Unit tests for money parsing and formatting, account numbers, the statement CSV and the homepage story maths (Node's built-in runner) |
| `npm run typecheck` | Type-check only (after one build) |

Then, from the repository root with the core running: `node scripts/web-browser-check.cjs` (one fictional account) `node scripts/send-browser-check.cjs` (two) and `node scripts/verify-web-browser-check.cjs` (two, core with Command off). `node scripts/story-verify-browser-check.cjs` checks the homepage at five widths and typed Verify through all three tiers (throwaway database, Command off; screenshots in build/screens/story). Sign-up allows five per hour, so restart the core between batches. Screenshots in build/screens/m5.

## Layout

| Path | Contents |
|---|---|
| `src/pages` | `index` (homepage), `signup`, `login`, `dashboard`, `send`, `receipt`, `verify`, `bills`, `savings`, `loans`, `statement`, `inbox`, `security` (Security Centre, phase I; held transfers since M4), `insights` (M4), `404` |
| `src/components` | Brand mark and weave, buttons, fields, status message, header, footer, app shell, receipt, bill outcome, Receive dialog and copy feedback, QR code and scanner, on-device camera, `home/` (the homepage sections: phone hero, payday story, features, Insights example, Shield, Verify practice, finish), `SiteHeader` (account actions stay visible at every width) and `SiteFooter`, `VerifyTyped` (typed fictional Verify with masked review), `Approve` (the PIN or passkey step of every money action), `PinInput` and `HeldTransfer` (a transfer Shield held, with its explanation and Cancel) |
| `src/lib` | API client and error wording, the session hook, keyed money calls (one Idempotency-Key until a definite answer), account-number parsing, formatting and QR payload, the statement CSV (all with tests), `approval.ts` (refusal wording, passkey creation and assertion through the browser's WebAuthn API, security event words), money parsing and Lagos formatting (with tests), sign-in helpers, `useSignedIn` (Go to dashboard on the homepage), `story.ts` (homepage payday moments, with tests), `practice.ts` (fictional Verify formats, masking and practised failures) |
| `src/styles/globals.css` | Brand and semantic tokens (light, with dark prepared), Tailwind theme, reduced motion |
| `public/brand` | SVG assets from ZubeKobo-Brand |

Dark mode is prepared through semantic tokens. Set `data-theme="dark"` on `<html>` to try it. It is not switched on until every screen has been checked in it.
