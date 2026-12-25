# How to start ZubeKobo, step by step

Follow this page every time you want to use ZubeKobo. Everything is already installed. All the money is pretend.

**Think of ZubeKobo as a small shop.** Your laptop is the shop. Starting ZubeKobo opens the doors and turns on the lights. The website and the phone app are two ways to walk in. If the shop is closed, nobody can get in.

## The short version

| Step | Do this |
|---|---|
| 1 | Plug in the SSD |
| 2 | Open **Docker Desktop** and wait for it to be ready |
| 3 | Open the ZubeKobo folder in **VS Code** and run the **start** command |
| 4 | Open the website, the phone app or the emulator |
| 5 | When you finish, run the **stop** command, then eject the SSD |

## Part 1 · Open the shop

### Step 1. Plug things in

1. Turn on the laptop and plug in its charger.
2. Plug in the SSD (the small external drive).
3. Open **File Explorer** and click **This PC**. You should see drive **D:**.

> The letter may be different, such as E:. That's fine. Look for the drive with the **technologies** folder.

### Step 2. Open Docker Desktop

Docker looks after the database. The database is ZubeKobo's notebook: it remembers every account and every kobo.

1. Press the **Windows key**.
2. Type `docker` and click **Docker Desktop**.
3. Wait until it says **Engine running** at the bottom left. This can take a few minutes.

Don't go to the next step until Docker is ready.

### Step 3. Open ZubeKobo in VS Code

1. Open **VS Code**.
2. Click **File › Open Folder**, choose `D:\technologies\ZubeKobo` and click **Select Folder**. If it is already open, skip this.
3. In the top menu click **Terminal › New Terminal**. A box opens at the bottom. This is where you type instructions for the laptop.
4. The line in the box should end with `ZubeKobo>`. That means you are in the right folder.

### Step 4. Start ZubeKobo

1. Copy this whole line:

   ```powershell
   powershell -ExecutionPolicy Bypass -File .\scripts\Start-ZubeKobo.ps1
   ```

2. Click inside the terminal, press **Ctrl+V** to paste, then press **Enter**.
3. Wait. It usually takes a minute or two, and sometimes longer. Don't close VS Code while it is working.

You are ready when the last line starts with:

```text
ZubeKobo is ready at http://127.0.0.1:8080.
```

The shop is open. It started four helpers:

| Name on screen | Its job |
|---|---|
| database | Remembers accounts and money |
| pay | Pretends to be the electricity company |
| ai | Explains things in simple words |
| core | The boss. It checks every payment |

## Part 2 · Walk in

Choose one way, or use them all. They show the same accounts and the same balances.

### Way A. The website

1. Open Chrome or Edge.
2. Type `http://localhost:8080` in the address bar and press **Enter**.
3. Click **Sign in** and use your ZubeKobo username and password.

### Way B. Your phone (best for videos)

1. Connect the phone to the laptop with the USB cable and unlock it.
2. If the phone asks **Allow USB debugging?**, tap **Allow**.
3. Paste this in the VS Code terminal and press **Enter**:

   ```powershell
   powershell -ExecutionPolicy Bypass -File .\scripts\Open-Android.ps1 -Phone
   ```

4. ZubeKobo opens on the phone. Sign in.

**Keep the cable in.** The cable is the road between your phone and the shop. If you unplug it, plug it back in and run the same line again.

### Way C. The emulator (a pretend phone on the laptop)

1. Paste this in the VS Code terminal and press **Enter**:

   ```powershell
   powershell -ExecutionPolicy Bypass -File .\scripts\Open-Android.ps1
   ```

2. A phone appears on the screen, and ZubeKobo opens in it.
3. It is slow for the first few minutes. If it says **System UI isn't responding**, click **Wait**.

You don't need to open Android Studio.

## Part 3 · Check that it works

1. Sign in. You should see your balance.
2. Open **Pay bills** and choose **Sample Household A**.
3. Type a small amount, review it and approve with your six-digit PIN. (A new account needs Verify Tier 1 and a PIN first.)
4. You should see a receipt. Everything works.

**Sample Shop C always fails on purpose.** It shows that your money comes back when a payment fails.

## Part 4 · Close the shop

1. Paste this in the VS Code terminal and press **Enter**:

   ```powershell
   powershell -ExecutionPolicy Bypass -File .\scripts\Stop-ZubeKobo.ps1
   ```

2. Wait for **ZubeKobo is off. Your accounts and money records are saved.**
3. Close the emulator window if you opened it.
4. Close VS Code and any folder that is open on the SSD.
5. Click the small **USB icon** near the clock and choose **Eject** for the SSD.
6. Unplug the SSD only when Windows says it is safe.

**Never pull the SSD out without ejecting it.** That can damage the files on it.

## If something goes wrong

| What you see | What to do |
|---|---|
| `Could not start the database. Is Docker Desktop running?` | Docker isn't ready. Finish step 2, then run the start command again |
| `This copy has no built core or local secrets` | You opened a different copy of ZubeKobo. Open the one on the SSD (step 3) |
| `The argument '.\scripts\...' does not exist` | The terminal is in the wrong folder. Do step 3 again |
| `core did not start`, `pay did not start` or `ai did not start` | Run the stop command, then the start command. If it happens again, open the log file named in the message |
| The website doesn't open | Run the start command again. It skips what is already running |
| The app says it could not reach ZubeKobo | Check that ZubeKobo is started and the cable is in, then run the Way B or Way C line again |
| `No phone found` | Unlock the phone, plug the cable in again and tap **Allow** |
| `The app is not installed` | Run the same line with ` -Install` added at the end |
| Too many sign-in attempts | Wait for the time it shows, then try again |

You can run the start command as often as you like. It never deletes your accounts.

## Three rules to remember

1. **Docker first**, then ZubeKobo.
2. **Keep the cable in** while you use the phone app.
3. **Stop, then eject,** before you unplug the SSD.

Need more? [Record a demo](guides/PRESENT.md#show-the-android-app) · [Install on a new computer](guides/INSTALLATION.md) · [Build the app again](guides/INSTALLATION.md#installable-android-app-and-emulator-m89) · [Command, the staff side](README.md#open-command)
