# ZubeKobo web (M5)

The new customer pages, built with Next.js 16 (Pages Router), React 19, TypeScript and Tailwind CSS 4, in the ZubeKobo brand (see [ZubeKobo-Brand](../ZubeKobo-Brand/ZubeKobo-Brand.md)). This first slice has the homepage, sign-up, sign-in and the dashboard. The other screens still live in the current pages at `/` until each replacement passes its checks.

## How it runs

`npm run build` writes a static export to `out/`. Java serves those files at http://127.0.0.1:8080/preview when `zubekobo.web.root` points at the folder, as the local profile does. The pages call `/api/v1/customer/...` on the same origin, so the existing HttpOnly cookies, exact Origin check, CSRF proof and Content-Security-Policy apply unchanged. There is no Node server, proxy or server-side code at run time, and no route that the current pages cannot already reach.

| Rule | Where it is enforced |
|---|---|
| Java is the only writer of money and decides every outcome | `src/lib/api.ts` only calls the API and shows replies |
| Types come from the contract | `npm run types` generates `src/lib/openapi.d.ts` from [contracts/openapi.yaml](../contracts/openapi.yaml) |
| `script-src 'self'` and `style-src 'self'` with no exceptions | `scripts/externalize-inline.mjs` moves Turbopack's one inline bootstrap into a same-origin file; `scripts/check-export.mjs` fails the build on any inline script, `<style>`, style attribute or other-origin URL |
| Homepage figures are an example, never customer data | `src/lib/sample.ts`, computed so the story always adds up |
| No font CDN, analytics or third-party script | Fonts come from pinned Fontsource packages and ship with the export |

## Commands (run in this folder)

| Command | What it does |
|---|---|
| `npm ci` | Install the exact pinned versions from package-lock.json (first time, or after a pull) |
| `npm run check` | Regenerate API types, type-check and build, then check the export. Restart the core afterwards |
| `npm run typecheck` | Type-check only (after one build) |

Then, from the repository root with the core running: `node scripts/web-browser-check.cjs` (creates one fictional account; screenshots in build/screens/m5).

## Layout

| Path | Contents |
|---|---|
| `src/pages` | `index` (homepage), `signup`, `login`, `dashboard`, `404` |
| `src/components` | Brand mark and weave, buttons, fields, status message, header, footer, app shell, sample wallet, payday story |
| `src/lib` | API client and error wording, money and Lagos date formatting, sign-in helpers, the homepage example |
| `src/styles/globals.css` | Brand and semantic tokens (light, with dark prepared), Tailwind theme, reduced motion |
| `public/brand` | SVG assets from ZubeKobo-Brand |

Dark mode is prepared through semantic tokens. Set `data-theme="dark"` on `<html>` to try it. It is not switched on until every screen has been checked in it.
