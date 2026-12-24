# One payday in Abuja • M8.0–M8.1

## First minute on the phone

Welcome shows the approved ZK mark, “Every kobo accounted for.” and one primary action, “Explore a payday”. Add the quiet line “Sample funds. No real money moves.” Reserve sign-in and account creation for M8.2. No inert buttons.

Home starts at ₦65,000.00 available. Use the web story’s ₦100,000 opening credit, ₦10,000 electricity payment and ₦25,000 set aside for a laptop. Represent money in integer kobo and format in NGN. Keep a ten-digit fictional account number as text including any leading zero. The amount and account can be hidden. Include a Tier 1 label, electricity receipt, savings progress and a prewritten insight explaining the 25% allocation.

Use the approved emerald #063F36, lime #C1F446, ivory #FAF8F2, ink #082F29 and white. Use dark text on lime. Respect safe areas, large text, TalkBack and reduced motion. Use labelled icons and 48 dp touch targets. Keep the balance and common actions visible before scrolling on a typical Android phone.

Use five tabs with real local content. Home shows the summary. Payments opens the sample receipt and read-only Shield walkthrough. Savings shows the laptop goal. Insights explains the allocation. Profile offers a sample-data notice, fixture controls and Exit preview. Use native back navigation. No staff tab.

Show a purely illustrative transfer review in Payments. Tap “Preview hold” to reserve ₦20,000. Available becomes ₦45,000, held becomes ₦20,000 and savings remain ₦25,000. Cancellation returns availability to ₦65,000. Never represent a hold as a completed debit. Keep the state shared across tabs, disable duplicate reservations and reset when exiting. No payment engine or PIN collection.

## Acceptance log

Record device, Expo SDK, Git revision, date, observed result and pass/fail/blocked per check. All start untested.

- [ ] Android bundle succeeds. No nested Git repository. No changes to web or backend.
- [ ] Welcome opens without banking services. All tabs work and Back returns predictably.
- [ ] ₦65,000 is available and ₦25,000 is saved. Hide balance also masks it from accessibility output.
- [ ] Hold and cancel preserve totals, even after rapid taps and tab switches.
- [ ] Profile exposes loading, empty and error fixtures in development. Retry restores sample data. Exit resets the preview.
- [ ] No clipped totals or blocked buttons on the actual phone at normal and increased text size.
- [ ] Capture Welcome, Home, held transfer and Insights screenshots using fictional data only.
- [ ] Record physical-device results separately from bundling and automated tests.

## Next Claude Code message after the phone run

“I tested the M8.1 preview on Android. Here are my observations and screenshots. Compare them with the acceptance log and fix confirmed issues first. Preserve the web brand and the shared fictional totals. Record what passed. Then outline M8.2 authentication screens and the M8.3 API integration based on the actual backend. Keep live authentication and financial actions disabled until the relevant integration work is verified.”
