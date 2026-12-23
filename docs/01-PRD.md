# ZubeKobo | Product requirements

**01 / 12 · Design v1.0 · 17 December 2026 · Simulation only**

## Expanded product · 18 December 2026

ZubeKobo is a simulated digital banking and financial services platform. The target home screen offers **Create account**, **Log in** and a quieter **Try demo**. Keep “Simulation only • No real money” visible everywhere. The installed wallet remains the temporary demo through M3.8. Registration, durable wallets and Command are planned.

- **Registered customer.** Choose a fictional profile, sandbox username and dedicated password. Return to a private wallet with a unique simulated ID, available and held funds, balance visibility control, statements, receipts and activity. Confirm a payment to another registered customer or saved beneficiary. Never show the recipient's balance. Offer sign out and account security.
- **Personal finance.** Save toward goals, buy simulated electricity and later other bills, apply for a fictional loan, review the schedule before acceptance, track disbursement, repay and monitor arrears. Add notifications, analytics, fraud alerts and read-only explanations grounded in authorized records. Borrowing is not income. Saving is a movement between assets.
- **ZubeKobo Verify.** Every registered customer has a simulated verification tier: Unverified, then Tier 1 Basic, Tier 2 Plus and Tier 3 Enhanced. Each tier allows larger payments per transaction and per Lagos day, enforced by Java. Upgrades use sample identities, an optional on-device selfie step or a sample, and sample address and bills. No real documents or photos ever leave the device. See [Verify](KYC.md).
- **Platform owner and authorized staff.** Private **ZubeKobo Command** requires a separate identity and MFA. Begin with permitted aggregates and masked exceptions. Cover customer growth, transactions, savings, loan portfolios, bills, fraud investigations, reconciliation, health, security, AI usage and expense, audit and executive reporting. Staff management comes later under explicit permissions. An optional executive assistant is read-only. No direct balance or ledger controls.
- **Presenter.** Try demo opens an isolated Ada and Emeka scenario. Show a separate read-only Command preview marked **Sample data** using isolated fixtures. No real staff login during presentations.

Follow the [personal banking brief](Personal-Banking.md), [Command brief](Command.md) and [ownership decision](P1-Ownership.md). Evaluate success by returning to unchanged finances after logout, completing a two-customer transfer with one debit, and demonstrating that demo reset cannot affect registered totals.

## The customer experience

Dr. Anthony Nzubechukwu Anyanwu • ZubeVision Technologies Ltd

**Every kobo accounted for.** ZubeKobo is a Nigerian digital banking simulation. A visitor should be able to follow one transfer from the customer screen to its ledger entries, then see how the same system handles a retry, a suspicious payment and a provider outage.

### Who needs what

- A first-time visitor, friend, conference participant, potential partner or recruiter has three minutes. Offer a guided path with no registration, genuine balances from the demo ledger and a plain-language explanation of each result.
- An engineer wants evidence. Link the transfer reference to redacted events, the API contract, the test that protects it and a diagram of the services.
- Dr. Tony wants to learn Java and Go while building. Each milestone ends with a working behaviour he can explain and a small exercise he completes himself.

### The first three minutes in Try demo

1. Select **Try demo**. Clearly label simulated funds. Open an isolated session as Ada with ₦100,000 and a saved beneficiary, Emeka, with ₦30,000.
2. Send ₦20,000. Show the receipt, Ada’s ₦80,000 balance and Emeka’s ₦50,000. Both account histories reference one posted transfer.
3. Open **How it works** and click **Replay last request**. Show the same reference and unchanged balances. Explain why losing a network response cannot create a second debit.
4. Inspect the paired entries in the same section. Show the equal and opposite entries. Display the total customer balance of ₦130,000 before and after the transfer.
5. Start a separate Lab case. Explain a risk hold, review the evidence and reject the simulated payment. Reset the session without affecting other visitors.

## Scope and release decisions

### Existing demonstration priorities

- **P0 · Core demo.** Session creation, account list, beneficiary lookup, transfer confirmation, receipt, history, read-only ledger inspection, reconciliation and reset. Show loading, insufficient funds, expired session and unavailable service states.
- **P0 · Pay, Intelligence and Shield.** One simulated provider flow, a reproducible delay, a risk review case, a trained model with reason evidence, and a bounded explanation through OpenRouter. A template remains available during an outage.
- **P0 · Lab.** Duplicate click, concurrent withdrawals, unavailable provider and suspicious activity. Each card states initial conditions, expected behaviour, observed outcome and a reset action.
- **Product workstreams.** P1 now means ownership, customer authentication and staff security. Follow [P1–P6 and Command](10-Roadmap.md#product-workstreams) alongside the engineering milestones. Reversals, extra providers and streaming remain deferred.

### Boundaries

Never collect identity documents, real BVNs or NINs, utility bills, facial images, real bank credentials or real card details. Verification uses synthetic fixtures only. No real money, credit decisions, arbitrary payment destinations or production bank integrations. No visitor access to infrastructure controls. Label prerecorded walkthroughs and sample previews explicitly.

### How to judge success

Observe five first-time testers. Aim for four to complete the normal transfer and replay in three minutes after readiness without help. Ask each to explain why there is only one debit. Record confusion points rather than personal details.

Require zero unbalanced journals, duplicate debits or cross-session reads across the release tests. Measure startup separately from warm latency. Keep a visible walkthrough available during startup. Target ₦0 new hosting charges and cap model use separately.

**Release owner.** Dr. Tony reviews the evidence in document 09 and approves sharing the demo. A failed money or isolation check blocks release even when the UI works.

[Project index and coding instructions](../AGENTS.md)
