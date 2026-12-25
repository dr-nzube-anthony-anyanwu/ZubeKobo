# Present ZubeKobo live

## Choose the demonstration

Three demos work today: **Try demo** with Ada and Emeka (the walkthrough below), a registered fictional account on the web, and the same account in the [Android app](../mobile/README.md#installed-app-and-emulator). Registration, transfers, bills, savings, loans and private Command are built. A public read-only /demo/command is still only planned. Use a clean browser profile with no staff login. Never project the private dashboard, enrollment material, personal activity or production connections.

## Before the audience arrives

Run the three README commands, check the projected screen at 100% zoom, close notifications and leave the terminal running in the background. Use a fresh tab on your own machine. Localhost is accessible only there. Share the screen, not the localhost URL. This version does not provide a public hosted link.

## Ninety-second walkthrough

- **0–15 seconds.** “This is ZubeKobo. We’re using fictional funds today. Ada has ₦100,000, and she wants to send Emeka ₦20,000.”
- **15–35 seconds.** Choose ₦20,000 and review. Ask the audience to check the beneficiary and fee. Confirm once. Show the simulated receipt and its reference.
- **35–55 seconds.** Choose Done. Point out the new ₦80,000 balance and reopen the receipt from Activity. Close it.
- **55–75 seconds.** “What if the network caused the same instruction to arrive twice?” Open How it works and replay. Show one reference, one debit and ₦130,000 combined. A new Send is a new payment. Replay uses the same ticket.
- **75–90 seconds.** Close the explanation. Try ₦90,000 and confirm. Explain the decline and unchanged balance. Reset before the next presentation.

## Show the Android app

1. The day before, restart the laptop and rehearse once from the start.
2. Start Docker Desktop, then run `Start-ZubeKobo.ps1` and `Open-Android.ps1 -Phone` as in the [README](../README.md#start-everything-and-open-the-mobile-app). Leave the cable connected. A phone is smoother than the emulator on a small laptop.
3. Use a fictional account that already has a PIN. Switch on Do Not Disturb.
4. Show Home, send a small transfer, then pay **Sample Household A**, which is paid at once. **Sample Shop C** always fails, to show the hold being released.
5. PIN screens are black in recordings on purpose. Cut from the review to the receipt.

## If the audience wants more

Open Ledger.java and LedgerTest.java. Explain how a synchronized method protects a single process. Two ₦70,000 requests compete for ₦100,000. Only one can succeed. This is a local test. The main wallet uses PostgreSQL locks and recovery instead. AI only words explanations in Shield and Insights; it never moves money.

## Visual acceptance checklist

Test in a current Edge or Chrome at desktop, projector and 360 px widths. Confirm no horizontal scroll, readable balances, keyboard focus, Escape to cancel, no unintended double submission and no clipped activity. Check print preview shows the demo receipt only. Record tested browser, date and any defect. Do not present these items as verified until you have checked them.
