# ZubeKobo Mobile · M8.2 preview

A native Android preview of "One payday in Abuja", built with Expo SDK 58, React Native and TypeScript. It opens in **Expo Go** on your phone and uses **fictional sample data only**: sign-in is practice only (nothing is sent, no account is created), there are no network calls and no real money. The web app, Java backend and database are untouched.

## Run it on your Android phone

1. Install **Expo Go** from Google Play. Put the phone on the same trusted Wi-Fi as the laptop.
2. In PowerShell, from the repository root:

   ```powershell
   Set-Location .\mobile
   npm ci            # first time only, or after a pull
   npx.cmd expo start --go
   ```

3. Keep the terminal open. In Expo Go tap **Scan QR code** and scan the QR the terminal prints. (This QR opens the app; it is not a ZubeKobo payment QR.)
4. Tap **Explore a payday**. Home should show **₦65,000.00** available. Press Ctrl+C in the terminal when you finish.

## What you should see

| Screen | What it shows |
|---|---|
| Welcome | The ZK mark, "Every kobo accounted for.", **Create account**, **Sign in** and **Explore a payday**, and "Sample funds. No real money moves. Sign-in is practice only in this version." |
| Create account / Sign in | Practice forms with the real rules (username 3–32 letters, numbers or underscores; password at least 15 characters). Use made-up details. Success opens the wallet as "Hi, {your display name}". In development a **Practice outcome** picker shows each error message |
| Home | ₦65,000.00 available, ₦25,000.00 saved, Tier 1 · Basic, account `041 827 5193`, Hide, four shortcuts, the insight and recent activity |
| Payments | A transfer review: **Preview hold** reserves ₦20,000 (available ₦45,000, held ₦20,000, saved ₦25,000); **Cancel hold** puts it back. Links to the electricity receipt and the Shield walkthrough |
| Savings | New laptop, ₦25,000 of ₦100,000, 25% |
| Insights | "You set aside 25% of payday", a bar and a list of the split |
| Profile | The sample-data notice, development screen states (loading, empty, error, restore), and **Sign out** when signed in (with **Simulate the session ending** in development) or **Exit preview** when exploring |

Checks, layout and design rules: [CLAUDE.md](CLAUDE.md). Requirements and progress: [docs/Mobile.md](../docs/Mobile.md).
