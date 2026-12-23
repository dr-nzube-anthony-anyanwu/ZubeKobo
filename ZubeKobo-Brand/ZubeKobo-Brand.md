# ZubeKobo | Every kobo accounted for.

## Positioning

For someone paying bills today and saving for tomorrow, ZubeKobo shows what is available, what is set aside and what is owed. Write as a helpful person who knows the difference between a payment, a saving and a loan. Let a customer understand a transaction before offering a technical explanation.

## Identity

Use ZubeKobo with capital Z and K. The angular Z and forward chevron form one ZK mark. Deep emerald anchors the wallet. Lime marks progress and primary actions against dark surfaces. Woven geometry lives in the corner of the wallet. The pattern is original decorative linework, with no claim to a particular cultural meaning. Never place it over figures.

Use assets/wordmark.svg on ivory, wordmark-inverse.svg on dark surfaces, icon.svg for the app and mark.svg for compact use. The SVG lockups use live text. For consistent browser rendering load Plus Jakarta Sans 800 locally or use the standalone mark beside styled text. Vector assets are hand-coded interpretations of Concept.png. The image is a direction reference, never a full-page screenshot to ship as UI.

Use tokens.css. Choose Inter for body and tabular amounts, Plus Jakarta Sans for headings, JetBrains Mono for reference IDs. Fall back to system fonts. Check ₦ glyphs. Keep dark text on lime. Use text and icons with status colours. Follow an 8 px spacing rhythm, 44 px minimum touch targets, visible focus and reduced motion. Test 360, 768 and 1440 px. For dark mode use deep ink surfaces, ivory type and restrained lime. Keep readable text on the patterned wallet.

## Home page story and sequence

**Navigation** • ZubeKobo · Payments · Savings · Loans · Sign in · Create account. Link only to working flows. Keep staff sign-in separate.

**Hero** • Every kobo accounted for.

Pay for electricity, put money towards a new laptop and see what’s left for the rest of the month.

Primary action “Create account”. Secondary “Explore a wallet”. Pair with a single, readable line “Explore with sample funds. No real money moves.” The standalone index.html preview uses only working in-page actions.

**One payday in Abuja** • ₦25,000 left your wallet. How much did you spend?

It’s Friday. The meter is running low, and you’ve promised yourself you’ll start saving for a laptop. By evening, your balance has gone from ₦100,000 to ₦75,000.

Only ₦5,000 went on electricity. The other ₦20,000 is still yours. You’re already 20% of the way to your goal.

Let the reader switch between Available, Saved and Spent. Keep this example separate from real session state. Each feature below answers the next question.

- **Where did it go?** Choose a date range and follow each payment from the statement to its receipt.
- **Did it reach them?** Review the name before you send. Find the reference again in Activity.
- **Did the electricity payment go through?** Check the latest status before trying again.
- **How close am I?** Give your savings a name. Set a target and track each contribution.
- **What do I owe?** Check the full repayment schedule before accepting a simulated loan.
- **Can I send more today?** Check your remaining allowance and the next verification step.

**Founder story** • Zube comes from our founder’s name, Nzubechukwu. Kobo is the smallest unit of the naira. Together they describe a simple promise. You should be able to follow your money down to the last kobo.

**Closing invitation** • What would you set aside first? Start with a goal and see how your next payment fits around it. [Create account] [Sign in]

**Footer** • ZubeVision Technologies Ltd · Banking simulation · Fictional funds only.

## Voice across the product

Use actual response data in the signed-in interface. Examples below illustrate states, never hardcode them.

| Moment | Suggested wording |
|---|---|
| Registration | Choose a display name and a unique password. Use sample details here. |
| Home | Hi, Tony. You have ₦75,000 available. |
| Goal | New laptop · ₦20,000 saved · ₦80,000 to go |
| Transfer review | Send ₦5,000 to {recipient}? Review the details before you confirm. |
| Uncertain result | We’re checking the payment. Keep this reference and check Activity before sending again. |
| KYC | You have {remaining} left to send today. View limits. |
| Camera | Use a sample or try your camera. We don’t need a real ID. |
| Loan | Your next repayment is {amount} on {date}. View schedule. |
| Inbox | Your electricity payment is complete. View receipt. |
| Command | {count} payments need review. Oldest pending payment · {age}. |
| Future AI | Ask where your money went this month. Only show this when verified and available. |

Keep the simulation notice subtle and readable near first entry, before sensitive actions and on independent artifacts. Avoid repeated banner text, hero warnings and developer badges. Never rely solely on a presenter being present. Mark receipts, CSV, printouts and tokens as simulated. Never request real identity documents, bank details or payment. No fake endorsements, regulator badges, deposit guarantees, download links or claims of live AI.
