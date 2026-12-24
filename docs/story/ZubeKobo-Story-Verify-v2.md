# ZubeKobo • One payday in Abuja

## Scope for the current Next.js application

Treat ZubeKobo-Homepage-v2.html as an interactive art direction and copy reference. Build native components within the existing Next.js export served by Spring. Keep routing, CSP, authenticated shell, ordering, sidebar, mobile navigation, Command isolation, Try demo and /classic restrictions. Do not paste the standalone document into the application. The preview has no login, external calls, camera or persistent state. Real customer screens must always use their own server data. Keep the current M6 release work intact.

## The landing page

A visitor should be able to answer three questions after one scroll. What can I do today? What happens when something looks unusual? How do I start?

1. **Header.** Keep the current ZK wordmark, sign in and create account links. Add anchor navigation for Payments, Savings & loans, AI Insights, Security and Verify. Collapse public links into an accessible disclosure on small screens. Preserve visible account entry and Try demo. No public staff action.
2. **Hero.** Use “Every kobo accounted for.” and the preview’s opening paragraph. Primary “Create account”, secondary “Try demo”, text link “Follow a payday”. Use existing working destinations. Keep one plain note by the actions about fictional funds. The illustration is a CSS perspective phone with a local woven texture, amount and two floating updates. Use original assets and local fonts. No WebGL dependency required. Honour reduced motion and touch, reserve space, avoid animation over amounts. On very narrow screens collapse floating messages into a caption. Use an accessible text alternative. No fake customer endorsements or regulatory claims.
3. **Story.** Use the preview’s five selectable moments. The final choice undoes a reservation. Keep the example independent of Try demo accounts, limits and live money routes. Explain the hold as one possible example, never a guaranteed rule. Make selection keyboard accessible without replacing focused controls. Keep a readable static fallback.
4. **Feature grid.** Use the six descriptions in the preview. Add one relevant action per card where an existing destination exists. Preserve sign-in redirects through allowlisted local destinations. No blind redirect to a money action. Add Receive with QR, recipient lookup, saved recipients and safe retry to the payment detail. Show bill status, printable receipts, savings progress and loan dates with fictional examples. Display only existing products.
5. **AI Insights.** Compare months with labelled figures and a data table equivalent to the bars. Show clearly marked prewritten examples on the landing page with no paid API calls. Signed-in Insights continues to use actual checked summaries and fallback text. Keep numerical totals visible independently of AI. No chat assistant claim.
6. **Shield.** Explain how a transfer can be reserved, cancelled or decided by authorized staff. Display the available amount separately from held money. Mention PIN, passkeys, sessions, freeze and recovery. Preserve background wording, reason codes, review permissions and Java control. Never imply automatic real fraud detection.
7. **Verify.** Use short tier comparison cards with current limits from policy. Public “Explore verification” opens a practice walkthrough only. Inside authenticated Verify, “Enter fictional details” and “Use sample” share the actual verification workflow below. Never sign a visitor up or start a verification on scroll.
8. **Finish.** “Ready to plan your next payday?” with Create account, Sign in and Try demo. FAQ covers fictional funds, whether a hold is a debit, why a limit changed and what happens to camera frames. Footer links to existing help, accessibility and privacy information only. Do not publish dead links. A small optional “How it works” disclosure can describe the Go electricity simulator, Python risk scoring, OpenRouter explanations, Java ledger and private Command review. Keep the product story first.

### Carry the story through the product

| Screen | Suggested copy | Action or rule |
|---|---|---|
| Onboarding | “Your account number is ready. Finish Tier 1 to send.” | Show only before Tier 1. Copy number or continue Verify. |
| Dashboard | “Available now” / “Set aside” / “Held for review” | Use distinct balances, never subtract the same hold twice. |
| Send and Receive | “Check the name before you send.” / “Share your number or QR.” | Resolve recipient again. Show authorization only after review. |
| Bills | “We’re waiting for confirmation. Don’t pay again.” | Pending only. Link to existing status. |
| Savings | “₦15,000 to go for your laptop.” | Compute from actual target, name and current total. Handle complete goals. |
| Loans | “See every repayment before you decide.” | Show schedule, total and next Lagos date. |
| Statement and inbox | “Follow this payment from review to receipt.” | Link only to the customer’s own item. |
| Insights | “What changed since last month?” | For a first month, explain the lack of a comparison. |
| Shield | “Your recipient hasn’t been paid. This amount is reserved.” | Pending only. Cancel or view status. |
| Security | “Choose how you approve payments.” | Show supported methods only. |
| Command | “Reserved funds awaiting review” | Mask data, audit decisions, keep staff language factual. |

Future ideas such as airtime, auto-save, KoboAI chat, native mobile and TV belong in the roadmap until shipped. Avoid adding marketing paragraphs to confirmation, security or error screens.

## Verify • two paths at every eligible tier

Keep existing accepted and rejected samples and their shortcuts exactly usable. Put the manual option first. Show the current tier, what changes next, required inputs, Back and Continue. Keep the chosen path explicit and discard draft values when leaving. Show a review with masked practice references and Edit before manual submission. No auto-upgrade when switching modes. The standalone preview compresses this review for exploration.

| Stage | Manual path | Existing alternative | Per payment / Lagos day on approval |
|---|---|---|---|
| Tier 1 | Invented alias like Demo-Amara and fictional NIN practice code ZK-NIN-4826 | Current sample identities | ₦25,000 / ₦50,000 |
| Tier 2 · Plus | Choose practice ID type, enter ZK-ID-3159, then use the existing local camera with preview, retake and discard or a sample portrait | Current sample selfie results | ₦100,000 / ₦200,000 |
| Tier 3 · Enhanced | Type Unit 14, Demo Crescent, select utility and enter ZK-BILL-8041. Render a watermarked fictional bill locally for confirmation. | Existing address and watermarked bill fixtures | ₦500,000 / ₦1,000,000 |

These are examples. Accept other invented values matching the patterns in the preview. Explain each format before input. Use constrained fields, e.g. unit number with fixed Demo street prefix. Do not request real NIN, BVN, phone, birth date, document uploads or utility files. No real identity lookup. Show “Practice details only. Never use your real NIN or documents.” Keep this prominent at entry even if general landing copy is understated.

### Integration and privacy

- Inspect the current Verify schema, sample outcomes and state machine first. Keep manual entry meaningful. Validate the structured fictional formats and evidence combination, show exact correction guidance and map to the existing simulation policy transparently. Do not secretly select sample A for every manual submission. Do not change the registered name, wallet or login with a practice alias.
- Prefer local parsing into limited typed facts such as practice document category, completed step and simulated evidence variant. Generate independent opaque evidence references. Only pass allowlisted synthetic facts to the registered flow. Discard raw text after review. Validate allowed combinations and tier sequence again on the server. Never accept caller-supplied approval status, limit or reviewer identity. A simulation confirms completion of fictional steps only.
- Do not retain raw form values or images in URLs, logs, browser storage, telemetry, exceptions, exports, staff notes or prompts. Use text rendering with escaping. Camera starts only on user action. Stop tracks on capture, denial, cancellation, navigation and component disposal. No image leaves the page. Keep sample fallback for missing permissions. Never use the KYC selfie as a passkey.
- Preserve pending, retry, rejection and approval events, inbox and history. A submitted Tier 3 case retains Tier 2 limits until a valid decision. With Command enabled use existing authorized staff review. With Command disabled preserve the clearly labelled simulated reviewer policy. Never ship the preview’s outcome buttons in signed-in customer UI. Prevent duplicate cases under retries and concurrent tabs. Re-fetch current limits after a decision. No retroactive changes to approved accounts.

## Acceptance evidence

1. Test at 360, 390, 768 and 1440 px, reduced motion, keyboard-only and 200% zoom. Capture desktop and mobile screenshots. Test header, anchors, story, chart alternative, all sign-in links, Back and sidebar regression. No horizontal overflow or clipped naira signs.
2. Check story amounts 100k → 90k → 65k → 45k available plus 20k held → 65k available. No ledger changes, live model calls or personalized information in public HTML.
3. Exercise all eight manual/sample sequences across three tiers. Test invalid raw eleven-digit input, wrong prefix, whitespace, duplicate submission, stale session, wrong tier, retry, camera denial and reload during review. Verify failed attempts never raise limits.
4. Verify Command on and off with disposable accounts. Test approval, rejection, resubmission and audit. Verify the exact boundary and one kobo above for each tier, including cumulative limits. Confirm old samples, statements, existing users, PIN and passkey checks still work.
5. Inspect redacted network and storage evidence for fictional sentinel strings and images. Run existing browser, Java, contract and web checks. Record pass, fail or blocked separately. Keep physical-device and human usability work open until actually completed.


## V2 requirements for public navigation and footer

These requirements take priority over the standalone example. Keep Sign in and Create account visible in the header at 320, 360, 390, 768 and 1440 px without opening a menu. Wrap both on a second row where necessary. Use Create account as the primary hero action, an existing customer sign-in link, and keep the original Try demo route accessible separately from the payday walkthrough. Repeat both account links before and inside the footer. Signed-in customers should see Go to dashboard in place of public account actions.

Use actual existing Next.js links for every account action. Never ship the preview dialog, duplicate auth forms, collect credentials on the landing page, or change session handling. Confirm returning users reach their own dashboard and new users reach registration and onboarding. Test login errors, sign out, refresh and browser Back. Preserve all signed-in menus.

Use the inverse brand mark, deep emerald footer, lime headings, readable grouped links, a compact ownership and simulation line with current year, and Back to top. Include FAQ, actual policy and support destinations only where available. Give each product link a precise matching section or existing route. No placeholder legal links, invented emails, staff sign-in, social profiles or unsupported certifications. Stack link groups on narrow phones, allow 44px tap areas and visible keyboard focus. Verify every repeated link and include screenshots of top and bottom on desktop and mobile. 
