# Five-minute acceptance check

Run the Java test command first. Then run the server. Use two browser tabs at the exact address printed in the run terminal. Leave the second tab untouched.

| Action in tab A | Expected result |
|---|---|
| Open the lab | Ada ₦100,000.00, Emeka ₦30,000.00, zero posted |
| Send 20000 | Ada ₦80,000.00, Emeka ₦50,000.00, one reference |
| Change input to 300, then replay | Same reference and balances. Replay uses 20000 |
| Send 90000 | Declined. One posted entry remains |
| Send 0.001 | Input error. No money moves |
| Send 0.01 | Ada ₦79,999.99, Emeka ₦50,000.01 |
| Inspect tab B | Still the original balances |
| Reset tab A | New session and no entries |

Use Tab and Enter to reach every control. Narrow the window to phone width. Check that currency, error messages and the replay button stay visible. Verify there are no requests to third-party sites. Refresh creates a fresh session, so this cannot yet recover transfers after a browser refresh.

For each new transfer select Review transfer and Confirm transfer. Close a successful receipt with Done. Open How it works for replay and combined funds. Confirm Reset wallet when prompted.

## Additional automation

Java checks include 100 races, 10 simultaneous retries, rejection cases, session revocation and cross-origin denial. If Node 22+ is already installed, keep the default-port server open and run `node scripts/ui-smoke.mjs` in a second terminal. It uses simulated page elements and real HTTP. It does not measure visual layout.

### Optional Chrome regression test

With Chrome installed, playwright-core available to Node and the default server running, use `node scripts/browser-check.cjs`. The Java application has no dependency on these tools. The test writes fictional screenshots and print PDFs under ignored `build/`. It covers four viewport sizes, repeated Enter, Activity, replay, reset, a discarded real response and a simulated 401. This checks print CSS. Check the native preview separately.

## Local credential checks on Windows x64

Run `java scripts/Guard.java` for the working tree. Review paths with `git diff --cached --name-only`. After staging, run `.\scripts\Scan-Secrets.ps1`. On a fresh checkout, use `.\scripts\Scan-Secrets.ps1 -Download` once to fetch the pinned Gitleaks release from GitHub into ignored build storage. Both the archive and executable have pinned SHA-256 checks. No project content is sent.

The scanner checks staged changes and all local Git refs. An unborn branch has no history, so repeat the scan after committing. Untracked files and unstaged changes are outside this Git scan. A failed scan blocks sharing. Review findings privately with redaction enabled.

## Evidence log

Record the date, OS, JDK version, commit, command, expected outcome, actual result and any remaining issue. Mark the manual browser check pending until actually completed. The original T01–T12 acceptance plan targets the future platform. The passing lab tests cover only part of it.
