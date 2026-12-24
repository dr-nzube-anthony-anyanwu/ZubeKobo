# Product direction • everyone should understand the first transfer

ZubeKobo is a Nigerian personal banking simulation for public demonstrations, friends, industry audiences, students, prospective partners and recruiters. A first-time visitor should be able to tell whose wallet is open, what can be done and whether money moved. An engineer can inspect the same result. Never introduce the product as a recruitment exercise.

## Planned main experience

Offer Create account, Log in and a quieter Try demo. Returning authenticated customers see their chosen fictional name, personal wallet reference, available and held balances, hide/show control, recent activity and usable actions. Support a desktop sidebar and mobile Home, Pay, Save, Loans and More. Include security and sign out. Show savings progress, next installment and bill history only when connected. Empty states must lead to real actions.

Private Command uses the [owner brief](../docs/Command.md). Default to seven days in Africa/Lagos with environment, refresh time and a simulation label. Show registered and active customers, posted transfer volume and unresolved payments above the trend, exception queue and masked timeline. Gate drill-downs separately. No fabricated charts or private previews.

## Existing demo priorities

1. Open the demo wallet as Ada. Keep the simulation label visible even when presenting in full screen. The existing demo needs no registration. Never substitute Ada for an expired registered login.
2. Make Emeka, the amount, source and zero fee clear before confirmation. Allow editing and cancelling. Only Confirm initiates a new payment. Keep the exact amount in the receipt.
3. Show a receipt only for a posted payment. Returning to the wallet should show the changed balance and a real activity item. Print via the browser. Do not promise an official statement. Never include secrets in receipts.
4. If declined, preserve balances and explain what happened. If the outcome is uncertain, retain the same command key for retry. Never invent a success. Keep repeat-request testing in How it works.
5. Separate the everyday app from technical details. Visitors should never need to know what a ledger is. The optional explanation must use the same Java response as the wallet.
6. Maintain clear empty, loading, expired, offline and duplicate states. Do not add dummy navigation, fake reviews, invented customer counts or implied regulatory approval.

## Current visual defaults

The approved identity is in [ZubeKobo-Brand](../ZubeKobo-Brand/ZubeKobo-Brand.md): tagline **Every kobo accounted for.**, deep emerald #063F36, electric lime #C1F446 and warm ivory #FAF8F2, the ZK monogram and original woven linework that never sits behind figures. Headings use Plus Jakarta Sans, body text and amounts Inter with tabular figures, reference IDs JetBrains Mono. The fonts ship with the site and are served by Java. Never load them from a font service. Use sentence case, naira amounts with two decimal places in the wallet, dark text on lime, an 8 px rhythm, 44 px touch targets, visible focus, reduced motion and text beside every status colour. Test at 360, 768 and 1440 px.

**Simulation notices.** Keep them discreet and readable: one line at first entry ("Explore with sample funds. No real money moves."), a confirmation at sign-up, and a clear label before sensitive steps and on anything that leaves the page (receipts, printouts, CSV). The footer says "Banking simulation · Fictional funds only". Avoid repeated banners, hero warnings and developer badges. Never imply a licence, regulator approval, deposit guarantee, live AI or a mobile app that does not exist. The demo wallet and Command keep their own visible labels.

## Future Next.js migration

M5 is complete: every customer screen is rebuilt in Next.js and served at `/` since 24 December 2026, with the previous pages at `/classic`, read-only for money since phase I (see [web/README.md](../web/README.md)). Story v2 (24 December 2026) replaced the homepage with "One payday in Abuja" and added typed fictional entry to Verify at every tier, following [the story brief](../docs/story/ZubeKobo-Story-Verify-v2.md). Every money action shows the approval step (PIN, passkey where available, Forgot PIN? and the page's own way back) inside the review, never as a separate pop-up. Retain the customer experience and optional engineering path. Build each route against a verified real API contract. Add searchable activity only once history exists. Add scoped Command and Lab routes only when access checks and their scenarios pass. Introduce AI insights only after evidence and fallback checks. Never place infrastructure controls in the public app.

Test with five people of different backgrounds. Give no guidance initially. Record whether each can send a transfer, find the receipt, distinguish simulated money and explain a decline. Then invite a technical viewer to explain the replay. Aim for four independent completions in three minutes. Record observations, never fictional scores.
