# ZubeKobo | Transaction security acceptance tests

Use only a disposable database, fake notification sink, simulated providers and synthetic accounts. Do not use a real banking PIN. For each test record build, method, expected and actual outcome, redacted evidence and pass, fail or blocked. These are planned tests. No results are claimed.

## Five-minute walkthrough for Anthony

1. Open two independent browser profiles. Sign in as A and B with fictional ₦100,000 each. Give A a tier permitting ₦25,000. Copy B's ten-digit number. Confirm B can receive with no PIN set.
2. From A, prepare a transfer to B. Before setup you should see “Create your transaction PIN”. Set and confirm an invented six-digit PIN. Verify the account number and balance stayed unchanged.
3. Review ₦25,000 with zero fee. Verify B's name and number. Enter one wrong PIN. Both balances must remain ₦100,000. No successful receipt should exist.
4. Enter the correct PIN on the valid review. Refresh after submission. A should have ₦75,000 and B ₦125,000. Check both statements for one matching transfer. Check that a second transfer prompts again.
5. Once passkeys are available, enrol one on A. Review another transfer and cancel the device prompt. Both balances must stay unchanged. Repeat with approval for ₦1,000 at zero fee. Expect ₦74,000 and ₦126,000.
6. Freeze A. Try another payment. Verify it is blocked even with the right PIN. Check activity and the security notification. Unfreeze only after the required identity check.

## Engineering checks

Run each case from a clean fixture unless deliberately testing a sequence. For every rejected action assert zero unauthorized financial effects, including holds, provider dispatches and scheduled jobs. Record security events independently.

| ID | Exercise | Required evidence |
|---|---|---|
| 01 | Fresh signup, existing customer, two simultaneous setup requests | No defaults. One credential. Stale login alone cannot enrol or replace it. |
| 02 | Leading zero, paste, keyboard, mismatched confirmation, repeated digits, longer or shorter input | Valid six digits preserved. Invalid values rejected server-side. Accessible error. |
| 03 | Each protected operation in the specification, including saved recipients and legacy confirmation APIs | Missing proof fails at service boundary. Valid proof authorizes only its own action. |
| 04 | Alter payee, amount, fee, meter, savings destination, loan terms or mandate after review | Old proof unusable. New review required. |
| 05 | Use another session or customer, expired intent, revoked session, changed PIN or forged client success flag | Rejected. No cross-user data in the response. |
| 06 | Two concurrent confirms with same and different keys, then lost response and retry | Exactly one execution and balanced postings. Original success recoverable. Changed request under same key rejected. |
| 07 | Two different intents racing against remaining balance or daily cap | Total committed cannot exceed funds or cap. No partial debit. |
| 08 | Fail PIN three then five times across browsers, including parallel attempts | Warning, durable lock, notification. Reload, passkey or restart cannot bypass lock. Test expiry and repeat lockouts. |
| 09 | Reset using expired, reused, wrong-purpose or newly issued replacement codes | Only the current correct proof works once. Verify old session, PIN and pending approval become invalid. |
| 10 | Revoke a credential, change origin, omit user verification, replay challenge, cancel device flow | No unauthorized success. Valid registered passkey works. Test unsupported browser and allowed PIN fallback. |
| 11 | Freeze after review, revoke mandate, repeat scheduled occurrence | No new unauthorized dispatch. Same occurrence runs once. In-flight settlement reconciles once. |
| 12 | Provider timeout followed by duplicate success or delayed failure | One order, one final outcome, no duplicate debit or refund. Unknown status remains pending until reconciled. |
| 13 | Tier below requirement, blocked account, high risk, unavailable required factor | Correct PIN cannot override restrictions. No silent fallback. |
| 14 | Inspect client storage, URLs, traces, errors, notifications, audit records, staff views and outbound AI payloads | No PIN, OTP, verifier, biometric data or secret-bearing request bodies exposed. Staff cannot approve for a customer. |
| 15 | Upgrade twice, compare records and rehearse rollback | No financial drift, changed account aliases or lost beneficiaries. Older builds cannot reopen unguarded debits. |
| 16 | Narrow mobile screen, desktop, keyboard and screen reader, Try demo and lab | No clipped controls or exposed digits. Clear focus and status. No access from isolated modes to registered accounts. |

For absent features mark the corresponding subcase deferred with the reason. For device-only checks identify actual hardware used. A browser virtual authenticator demonstrates protocol behaviour only. Record any remaining physical device checks. Do not release the protected payment flow with an unguarded alternative route.
