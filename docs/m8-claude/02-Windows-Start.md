# Anthony’s first Android run

1. In VS Code open the existing ZubeKobo folder on the external SSD. You should see web, services and PHASES.md. Put this kit under docs/m8-claude/. Keep the starter instructions outside mobile so Expo can create its project there.
2. Install Expo Go from Google Play on your Android phone. Use the same trusted Wi-Fi as your Windows laptop. Leave PostgreSQL, Go, Spring and Python off for this preview if you wish.
3. Give Claude Code the first prompt. Let it create mobile once. No Python virtual environment, new Supabase project or OpenRouter key is needed.
4. Once Claude reports the project is ready, use its running Metro terminal if available. Otherwise open a fresh PowerShell terminal at the repository root and run the following.

~~~powershell
Get-Location
Test-Path .\mobile\package.json
~~~

If the result is True, continue.

~~~powershell
Set-Location .\mobile
npx.cmd expo start --go
~~~

5. Keep that terminal open. Use Scan QR code in Expo Go. The terminal QR opens the app. It is separate from a ZubeKobo payment QR.
6. Tap Explore a payday. The balance should read ₦65,000.00. Run the checklist in the third file.
7. Press Ctrl+C in Metro when finished. Next time repeat step 4 from the repository root. Do not scaffold again.

## When something goes wrong

- Missing package.json means the current folder or the scaffold needs checking. Give Claude the output of Get-Location and Get-ChildItem -Name.
- If npx is missing, have Claude check Node LTS and PATH. Reopen the terminal after installation. On Windows use npx.cmd if PowerShell blocks npx.ps1.
- If the QR opens a development client prompt, verify the project targets Expo Go. On SDK mismatch give Claude the exact versions before it changes dependencies.
- If Metro cannot connect, check the same trusted Wi-Fi, guest isolation and Windows private network permissions. Keep firewall protection enabled. No need to expose port 8080 or open a public tunnel.
- If changes disappear, check that the SSD remains mounted and that VS Code and Metro point to the same mobile folder. Stop Metro before disconnecting the drive.

[Expo project setup](https://docs.expo.dev/get-started/create-a-project/) · [First run](https://docs.expo.dev/get-started/start-developing/) · [Expo Go for Android](https://play.google.com/store/apps/details?id=host.exp.exponent)
