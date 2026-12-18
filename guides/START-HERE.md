# Start here on Dr. Tony’s Windows laptop

For an existing checkout, start with the [installation guide](INSTALLATION.md). It lists prerequisites by milestone, including the portable Go toolchain. Use the extraction steps below only for a new copy.

## 1. Put the files on your Transcend SSD

1. Connect the drive. In File Explorer select This PC. Confirm its letter, for example D:. Replace D: below if Windows assigned another letter.
2. Open the existing `D:\technologies` directory. If an older ZubeKobo folder exists, keep it intact. Create `D:\technologies\new-build` for this extraction and use that extra folder in every path below.
3. Right-click the downloaded ZIP → Extract All. Select `D:\technologies` as the destination. The archive already contains a ZubeKobo folder. Avoid opening files from inside the compressed view.
4. Find README.md, AGENTS.md, docs, services and scripts together. The folder containing all five is the project root. If you see another ZubeKobo folder, open that inner folder.
5. In VS Code choose File → Open Folder and select that root. Review the files before trusting the workspace. Select README.md and press Ctrl+Shift+V for a preview.
6. Keep source on the SSD and install tools on Windows normally. Keep a backup elsewhere. Stop Java and close the editor before safely ejecting the SSD.

## 2. Check what is already installed

Select Terminal → New Terminal. Choose PowerShell. Type each line separately. Do not paste the prompt shown by PowerShell.

```powershell
Set-Location 'D:\technologies\ZubeKobo'
Get-Location
Test-Path .\scripts\Build.java
java -version
javac -version
git --version
```

The file check must say True. Java runs programs. Javac turns source into instructions for Java. Both should report 21 for the tested setup. Git tracks changes and is optional for running the lab. A missing command means install that tool or correct its path.

## 3. Install only the missing tools

- **JDK 21.** At [Eclipse Temurin](https://adoptium.net/temurin/releases/?version=21) select Windows, 21 LTS, JDK, MSI and your architecture. Check Settings → System → About → System type if unsure. Use x64 for a typical Intel/AMD 64-bit laptop. Open the installer. Enable the PATH option and JAVA_HOME if offered. Keep the default installation directory. See [Windows options](https://adoptium.net/installation/windows/).
- **Git.** Use [Git for Windows](https://git-scm.com/install/windows). The standard installation is sufficient. Choose VS Code as editor if desired. Sign-in is unnecessary for local history.
- **Editor.** In VS Code press Ctrl+Shift+X, search for Extension Pack for Java from Microsoft and install. See [VS Code Java](https://code.visualstudio.com/docs/java/java-tutorial). Keep your existing Codex or Claude Code setup. Use only one assistant to edit the working tree at a time.

Close all VS Code windows, reopen the folder and repeat step 2. No global Maven, Docker, Go, Node, Python, cloud account or AI credit is required to run the Java lab.

## 4. First run

```powershell
java scripts/Guard.java
java scripts/Build.java test
java scripts/Build.java run
```

The first command scans selected source files for some common secret patterns. The second compiles and runs two test groups. Expect PASS for ledger checks and HTTP checks. If any check fails, save the redacted error and use the troubleshooting section before proceeding.

The final command stays busy. This is normal. Keep the terminal open and type `http://127.0.0.1:8068` into Edge or Chrome. Use the exact address. Do not open index.html directly or use Live Server. The Java server provides the balances.

Try the [first transfer](CHECKS.md). Click inside the VS Code terminal and press Ctrl+C to stop. To run again use the final command. You can also press Ctrl+Shift+P → Tasks: Run Task → ZubeKobo - Test or ZubeKobo - Run.

## 5. Save a local checkpoint

After tests, check whether an existing repository owns this folder.

```powershell
git rev-parse --show-toplevel
```

If it reports no repository, run `git init -b main` here. If it reports a parent directory, check the folder before staging anything. Keep the Word copies outside version control if you prefer a text-only repository.

```powershell
git status --short
git add -- .gitignore .gitattributes .github .vscode .env.example AGENTS.md CLAUDE.md README.md PHASES.md docs services scripts guides prompts
git diff --cached --stat
git diff --cached --check
.\scripts\Scan-Secrets.ps1 -Download
```

The scan downloads a verified Windows x64 binary on first use. Repeat `.\scripts\Scan-Secrets.ps1` after committing. If Git reports dubious ownership on a trusted SSD, use `git -c safe.directory=D:/technologies/ZubeKobo status` for a single command. Check the path and never trust all directories.

Review the staged file list within VS Code Source Control. Never stage a real .env file or key. If Git needs your identity, use `git config user.name "Anthony Anyanwu"` and set `git config user.email "YOUR_COMMIT_EMAIL"` with your own GitHub privacy email instead of the placeholder. Then run `git commit -m "Start ZubeKobo local transfer lab"`. This is local history only.

## 6. If something goes wrong

- **Build.java cannot be found.** Check Get-Location and Test-Path above. Open the folder with README.md.
- **Java missing or wrong version.** Run `where.exe java` and `where.exe javac`. Check whether an older Java path comes first. Use a JDK 21 installation and restart VS Code. Do not delete unrelated JDKs.
- **Address already in use.** Stop a previous lab with Ctrl+C or use `java scripts/Build.java run 8078` and browse to `http://127.0.0.1:8078`.
- **Browser cannot connect.** Confirm the run terminal is still running. Use http, 127.0.0.1 and the printed port. No firewall opening, router forwarding, public tunnels or administrator terminal is needed.
- **Session expired or limit reached.** Press Reset demo after 30 minutes. Restart the lab if all slots are occupied. Only lab data disappears.
- **Class errors after edits.** Stop Java, inspect the first error, fix it, then retest. Never erase the project folder. Generated classes live in build/lab-classes.
- **SSD disconnects.** Reconnect, verify the drive letter and reopen VS Code. Do not continue writing to an unexpected drive.

For assistant help copy [the initial prompt](../prompts/FIRST.md). Share the failing command and first error with secrets removed.
