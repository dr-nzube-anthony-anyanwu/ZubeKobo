# ZubeKobo Mobile (M8)

Read the root [AGENTS.md](../AGENTS.md) and [CLAUDE.md](../CLAUDE.md) first; they apply here too. Then [docs/Mobile.md](../docs/Mobile.md) (requirements and the M8 progress), [the M8 kit](../docs/m8-claude/) and [PHASES.md](../PHASES.md) (the milestone checklist). This folder is the Expo app only. It is part of the main repository: never run `git init` here.

## Current scope: M8.0–M8.9

A native Expo Go preview of "One payday in Abuja", from Welcome to a fictional five-tab wallet, with practice Create account and Sign in screens (M8.2). **Practice mode (the default) is fixture data only**: `src/fixtures/` holds the wallet state (a pure reducer behind one provider) and `src/lib/auth/` the sign-in boundary; screens use the `AuthClient` interface, and the practice client has no network and no storage. Passwords stay in the form until sent, then are cleared; never log or store them. Practice mode has no network call, no PIN, no payment engine and no AI; there is no staff screen in any mode. M8.3 adds connected mode: `src/lib/auth/native.ts` talks to the Java `/api/v1/app` routes, only when Metro starts with `EXPO_PUBLIC_ZUBEKOBO_API` set to a loopback address (`src/lib/api/config.ts`). The access token stays in memory, the refresh token in `expo-secure-store`, and refreshes are serialized. Call only routes in [contracts/openapi.yaml](../contracts/openapi.yaml) and regenerate `src/lib/api/openapi.d.ts` with `npm run types` after a contract change. M8.4 adds transfers and bills (`src/lib/pay.ts`, `src/lib/usePayment.ts`, `src/screens/SendScreen.tsx`, `src/screens/BillsScreen.tsx`): approval by the transaction PIN only, held in the form until sent and never stored or logged; before a confirmation is sent its review and a random `Idempotency-Key` are saved in secure storage (`src/lib/pending.ts`) and only a definite answer from Java removes them; a retry always reuses the key. Never decide a payment in the app: show what Java answered. M8.5–M8.6 add every other web feature through `/api/v1/app` (the Java app routes reuse the web handlers) and phone features: `useAction` for any keyed write, Receive and Scan (only the `ZK1:NGN:` QR format), the inbox bell, pull-to-refresh (`Screen onRefresh`), haptics, sharing, and an optional app lock (`src/lib/appLock.tsx`) that is a local gate only and never approves anything. Not built, with reasons in docs/Mobile.md: push, phone passkeys, device signing. Dark mode was built in M8.7, share statement and the Verify camera in M8.8, and the installable APK in M8.9.

## Commands (in this folder, PowerShell)

| Command | What it does |
|---|---|
| `npm ci` | Install the exact versions in package-lock.json |
| `npm run check` | Type-check (no output files), unit tests, lint and Expo's dependency check |
| `npm test` | Unit tests for money formatting, the preview state, the sign-in rules, the practice and native clients, the records helpers and the payment rules (Node's built-in runner) |
| `npm run types` | Regenerate the API types from contracts/openapi.yaml |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run lint` | `expo lint` |
| `npx.cmd expo install --check` | Native package versions match the Expo SDK |
| `npx.cmd expo-doctor` | Project health check (needs the network) |
| `npx.cmd expo export --platform android --output-dir ..\build\mobile-android` | Prove the Android bundle builds; the output folder is disposable and ignored |
| `npx.cmd expo start --go` | Start Metro for Expo Go on the phone (same trusted Wi-Fi) |

## Layout

| Path | Contents |
|---|---|
| `src/app` | Routes only (Expo Router). `index` is Welcome, `(preview)` holds the five tabs, `receipt` and `shield` sit above the tabs so Back returns to where you came from |
| `src/screens` | One component per screen |
| `src/components` | Reusable pieces; `ui/` holds the brand primitives (text, button, card, icon, mark, screen) |
| `src/fixtures` | Story figures in integer kobo, the preview reducer and its provider (with tests) |
| `src/lib` | Money formatting (with tests), the reduced-motion and large-text hooks, and `auth/` (types, field rules and wording, practice client, provider, navigation; with tests) |
| `src/theme` | Brand tokens from ZubeKobo-Brand/tokens.css |
| `assets/images` | Icon, adaptive icon layers, splash and favicon rendered from the approved ZK mark |

## Design rules

- Brand: emerald `#063F36`, lime `#C1F446` (always with dark text), ivory `#FAF8F2`, ink `#082F29`, white. Light and dark palettes live in `src/theme/palettes.ts` by role; never write a hex colour in a component (except the brand mark and the fixed QR code): read the palette with `useColors()` or build styles with `const makeStyles = (colors: Palette) => StyleSheet.create(...)` and `useStyles(makeStyles)`. Text on lime uses `onLime`; the wallet surface uses `wallet` and `onWallet`; rows inside cards use `raised`; text fields use `field`. Inter for text and amounts, Plus Jakarta Sans for headings, JetBrains Mono for references, all bundled from `@expo-google-fonts` (no download at run time). The mark is drawn from the brand SVG paths; never redraw or replace it.
- Money is integer kobo, formatted by `src/lib/money.ts`. Account numbers are ten-digit strings. A hold is reserved money, never shown as a debit.
- Touch targets at least 48 dp, labelled icons, TalkBack labels that speak naira in words, hidden balances hidden from TalkBack too, font scaling left on, no motion when the phone asks for reduced motion, safe areas respected.
- No WebView, no screenshots of the web app, no remote fonts, no paid service, no inert buttons. Development-only controls sit behind `__DEV__`.

## Expo rules (kept from the SDK 58 template)

- Expo changes every SDK. Check the docs for SDK 58 (`https://docs.expo.dev/versions/v58.0.0/`) rather than memory.
- Install native packages with `npx.cmd expo install <package>` so versions match the SDK. Expo Go runs only the native modules it bundles: check a new package is supported before using it.
- `android/` and `ios/` are generated by prebuild and ignored. Configure native behaviour in `app.json`.
- Expo Go cannot show the app's own icon or splash. Since M8.9 `scripts/Build-Android.ps1` builds an APK locally (NTFS drive, short path) and `scripts/Open-Android.ps1` opens it. `plugins/with-loopback-http.js` allows plain http to loopback only; never widen it. No paid build service without approval.
