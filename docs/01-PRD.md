# ZubeKobo | Product requirements

**01 / 12 · Design v1.0 · 17 December 2026 · Simulation only**

## The customer experience

Dr. Anthony Nzubechukwu Anyanwu • ZubeVision Technologies Ltd

**Every kobo accounted for.** ZubeKobo is a Nigerian digital banking simulation. A visitor should be able to follow one transfer from the customer screen to its ledger entries, then see how the same system handles a retry, a suspicious payment and a provider outage.

### Who needs what

- A first-time visitor, friend, conference participant, potential partner or recruiter has three minutes. Offer a guided path with no registration, genuine balances from the demo ledger and a plain-language explanation of each result.
- An engineer wants evidence. Link the transfer reference to redacted events, the API contract, the test that protects it and a diagram of the services.
- Dr. Tony wants to learn Java and Go while building. Each milestone ends with a working behaviour he can explain and a small exercise he completes himself.

### The first three minutes

1. Select **Launch demo**. Clearly label simulated funds. Open an isolated session as Ada with ₦100,000 and a saved beneficiary, Emeka, with ₦30,000.
2. Send ₦20,000. Show the receipt, Ada’s ₦80,000 balance and Emeka’s ₦50,000. Both account histories reference one posted transfer.
3. Open **How it works** and click **Replay last request**. Show the same reference and unchanged balances. Explain why losing a network response cannot create a second debit.
4. Inspect the paired entries in the same section. Show the equal and opposite entries. Display the total customer balance of ₦130,000 before and after the transfer.
5. Start a separate Lab case. Explain a risk hold, review the evidence and reject the simulated payment. Reset the session without affecting other visitors.

## Scope and release decisions

### What ships first

- **P0 · Core and Command.** Session creation, account list, beneficiary lookup, transfer confirmation, receipt, history, read-only ledger inspection, reconciliation and reset. Show loading, insufficient funds, expired session and unavailable service states.
- **P0 · Pay, Intelligence and Shield.** One simulated provider flow, a reproducible delay, a risk review case, a trained model with reason evidence, and a bounded explanation through OpenRouter. A template remains available during an outage.
- **P0 · Lab.** Duplicate click, concurrent withdrawals, unavailable provider and suspicious activity. Each card states initial conditions, expected behaviour, observed outcome and a reset action.
- **P1 · After the demo passes.** Statements, savings goals, simulated bill pay, reversals, a second provider, investigation agents, event streaming and local operations dashboards. Keep these out of the first transfer sprint.

### Boundaries

Never collect identity documents, real bank credentials or real card details. No real money, credit decisions, arbitrary payment destinations or production bank integrations. No visitor access to infrastructure controls. Label prerecorded walkthroughs and sample previews explicitly.

### How to judge success

Observe five first-time testers. Aim for four to complete the normal transfer and replay in three minutes after readiness without help. Ask each to explain why there is only one debit. Record confusion points rather than personal details.

Require zero unbalanced journals, duplicate debits or cross-session reads across the release tests. Measure startup separately from warm latency. Keep a visible walkthrough available during startup. Target ₦0 new hosting charges and cap model use separately.

**Release owner.** Dr. Tony reviews the evidence in document 09 and approves sharing the demo. A failed money or isolation check blocks release even when the UI works.

[Project index and coding instructions](../AGENTS.md)
