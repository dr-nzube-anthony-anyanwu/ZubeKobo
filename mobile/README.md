# ZubeKobo Mobile · M8.9

A native Android preview of "One payday in Abuja", built with Expo SDK 58, React Native and TypeScript. It installs as an app ([M8.9](#installed-app-and-emulator)) or opens in **Expo Go**. In Expo Go it runs by default in **practice mode**: fictional sample data, practice sign-in, no network calls. In **connected mode** (M8.3–M8.8), which the installed app uses, it signs in to the ZubeKobo running on your own laptop, over the USB cable, and does everything the website does. Money is always fictional.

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

## Connected mode: sign in to your own ZubeKobo

This needs the core started with the app routes switched on (`--zubekobo.app.enabled=true`, which needs identity V7 on its database), Android platform tools (see the [installation guide](../guides/INSTALLATION.md#android-platform-tools-m83-connected-mode)) and USB debugging on the phone. Everything travels over the cable; nothing listens on Wi-Fi.

1. Connect the phone by USB and accept "Allow USB debugging?". In PowerShell:

   ```powershell
   $adb = "D:\technologies\ZubeKobo\build\android-tools\platform-tools\adb.exe"
   & $adb devices                      # the phone should show as "device"
   & $adb reverse tcp:8080 tcp:8080    # the phone's 127.0.0.1:8080 reaches the laptop's core
   & $adb reverse tcp:8081 tcp:8081    # and its 127.0.0.1:8081 reaches Metro
   ```

2. Start Metro in connected mode, from the repository root:

   ```powershell
   Set-Location .\mobile
   $env:EXPO_PUBLIC_ZUBEKOBO_API = "http://127.0.0.1:8080"
   npx.cmd expo start --go --localhost
   ```

   Only a loopback address is accepted; anything else leaves the app in practice mode.
3. In Expo Go, scan the QR code (it reads `exp://127.0.0.1:8081`). Welcome offers **Create account** and **Sign in** (the same accounts work on the web). Home shows your real available balance, what is left to send today, your tier, account number and latest activity. **Payments** lists your whole statement, **Savings** your goals and **Insights** each month (this month and 12 back). Profile lists the phones signed in, with **Sign out** for each other phone.
4. **Send money** and **Pay bills** (on Home and Payments) work like the website: review, then approve with your six-digit transaction PIN. Create the PIN first in Profile › Security (or on the website). Pay bills uses fictional meters, each with a fixed result so you can try every outcome: Sample Household A pays at once, B pays after a short wait, Sample Shop C always fails (the money comes back) and D fails after a short wait. You can also type a meter number such as `ZKM-1000-0001`. The PIN is never stored, and screenshots are blocked while it can be typed. If the phone loses the connection after you approve, the app says "Checking your payment. Please don't send again"; **Retry with my PIN** repeats the same request and can never pay twice. If you close the app meanwhile, Send and Pay bills open on "Check your last payment" next time.
5. Everything else the website does is here too. **Home**: the bell (inbox), hide balances, copy your account number, and shortcuts to Send money, Receive, Pay bills, Scan QR, Savings and Loans. **Payments**: send, receive, scan, bills, saved recipients, Shield checks, recent transfers with shareable receipts, your statement and **Share statement** (a month as a spreadsheet file). **Verify** Tier 2 can use your camera for the selfie step; the picture stays on the phone. **Savings**: create goals, add and withdraw with your PIN. **Profile**: Verify, Security (PIN, freeze, sessions), Inbox, Loans, saved recipients, Receive and **App lock** (fingerprint). **Create account** works in the app as well. Pull down on most screens to refresh. **Dark mode** follows your phone's dark theme, or choose Light or Dark in Profile › Appearance.
6. Closing and reopening the app keeps you signed in (the refresh token is in the phone's secure storage). Signing out, revoking the phone from another phone or the web Security Centre, or "sign out everywhere" on the web ends it.

To go back to practice mode, start Metro without `EXPO_PUBLIC_ZUBEKOBO_API` (close the terminal or run `Remove-Item Env:EXPO_PUBLIC_ZUBEKOBO_API`).

## Installed app and emulator

An installable build needs neither Expo Go nor Metro. Set it up once with the [installation guide](../guides/INSTALLATION.md#installable-android-app-and-emulator-m89). To show or record it, from the repository copy that built the APK:

1. Start Docker Desktop, then run `powershell -ExecutionPolicy Bypass -File .\scripts\Start-ZubeKobo.ps1`. It starts the database, bill simulator, AI service and core. If this copy has no local secrets or built core, add `-Project` and the folder that has them. The connected app needs the laptop running and the USB cable for everything except **Explore a payday**.
2. Run `powershell -ExecutionPolicy Bypass -File .\scripts\Open-Android.ps1` for the emulator, or add `-Phone` for a USB phone. Add `-Install` after a new build.
3. After a fresh start, give the emulator a few minutes until it responds smoothly. If Android says "System UI isn't responding", choose **Wait**.
4. Record the emulator with its own tool: **⋯** (Extended controls) › **Record and Playback**. PIN screens block screenshots and recordings on purpose, so expect them to be black.

Run the script again whenever the cable or emulator was disconnected: it restores the link to port 8080. After changing the app's code, run `Build-Android.ps1` again; an installed app does not update itself.

Checks, layout and design rules: [CLAUDE.md](CLAUDE.md). Requirements and progress: [docs/Mobile.md](../docs/Mobile.md).
