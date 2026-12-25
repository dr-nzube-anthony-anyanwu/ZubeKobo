import assert from "node:assert/strict";
import { test } from "node:test";

import { accountQrPayload, declineText, meterScenario, normalizeMeter, normalizeAccountNumber, parseAccountQr, parsePending, problemText, readAction, readConfirm, receiptText, refusal, reviewProblem, shareText, toKobo, uuidFrom } from "./pay.ts";

test("naira typed by a person becomes integer kobo", () => {
  assert.equal(toKobo("1500"), 150_000);
  assert.equal(toKobo("₦1,500.5"), 150_050);
  assert.equal(toKobo(" 20 000.05 "), 2_000_005);
  assert.equal(toKobo("0.01"), 1);
  assert.equal(toKobo("1000000000"), 100_000_000_000);
  for (const bad of ["", "0", "0.00", "1.234", "-5", "1e3", "12a", "1000000000.01", "١٢٣"]) assert.equal(toKobo(bad), null, bad);
});

test("account numbers are exactly ten ASCII digits", () => {
  assert.equal(normalizeAccountNumber("080 462 5193"), "0804625193");
  assert.equal(normalizeAccountNumber("080-462-5193"), "0804625193");
  for (const bad of ["080462519", "08046251931", "080462519a", "０８０４６２５１９３"]) assert.equal(normalizeAccountNumber(bad), null, bad);
});

test("approval refusals use the web's words and say nothing was sent", () => {
  assert.equal(refusal(403, { code: "INVALID_PIN", attemptsRemaining: 4, warning: false })?.text, "That PIN isn’t right. 4 tries left. Nothing was sent.");
  assert.match(refusal(403, { code: "INVALID_PIN", attemptsRemaining: 1, warning: true })?.text ?? "", /Careful: 1 try left/);
  assert.match(refusal(423, { code: "TEMPORARILY_LOCKED", retryAt: "2026-12-25T13:05:00Z", recoveryRequired: false })?.text ?? "", /after 14:05/);
  assert.equal(refusal(428, { code: "PIN_SETUP_REQUIRED", resetAllowed: false })?.setUp, true);
  assert.match(refusal(423, { code: "FROZEN" })?.text ?? "", /frozen/);
  assert.equal(refusal(422, { code: "INSUFFICIENT_FUNDS" }), null);
});

test("only a definite answer settles a confirmation", () => {
  assert.deepEqual(readConfirm(0, null), { kind: "uncertain" });
  assert.deepEqual(readConfirm(502, null), { kind: "uncertain" });
  assert.deepEqual(readConfirm(503, { code: "UNAVAILABLE" }), { kind: "uncertain" });
  assert.equal(readConfirm(503, { code: "SECURITY_UNAVAILABLE" }).kind, "refused");
  assert.deepEqual(readConfirm(201, { state: "POSTED" }), { kind: "receipt", receipt: { state: "POSTED" }, replay: false });
  assert.deepEqual(readConfirm(200, { state: "POSTED" }), { kind: "receipt", receipt: { state: "POSTED" }, replay: true });
  assert.equal(readConfirm(202, { state: "HELD" }).kind, "receipt");
  assert.equal(readConfirm(422, { state: "DECLINED", reason: "LIMIT_DAILY" }).kind, "receipt");
  assert.deepEqual(readConfirm(422, { code: "INTENT_EXPIRED" }), { kind: "expired" });
  assert.equal(readConfirm(403, { code: "INVALID_PIN", attemptsRemaining: 3 }).kind, "refused");
  assert.equal(readConfirm(409, { code: "KEY_CONFLICT" }).kind, "failed");
});

test("declines and review problems are worded as on the web", () => {
  assert.equal(declineText("LIMIT_UNVERIFIED"), "Finish setup in Profile › Verify to start sending money.");
  assert.equal(declineText("INSUFFICIENT_FUNDS"), "You do not have enough in your wallet for that payment.");
  assert.equal(declineText("LIMIT_DAILY", { remainingKobo: 500_000 }), "That would go over your daily limit. You can still send ₦5,000.00 today.");
  assert.match(reviewProblem(404, null, "transfer"), /couldn’t confirm this ZubeKobo account/);
  assert.match(reviewProblem(422, { code: "SELF_TRANSFER" }, "transfer"), /your own account/);
  assert.match(reviewProblem(0, null, "bill"), /Nothing was sent/);
});

test("a stored reminder is read back only if it is exactly what the app wrote", () => {
  const good = { kind: "transfer", username: "tolu", intentId: "00000000-0000-4000-8000-0000000000aa", key: "00000000-0000-4000-8000-0000000000bb", amountKobo: 150_000, payee: "Ada", savedAt: "2026-12-25T10:00:00Z" };
  assert.deepEqual(parsePending(JSON.stringify(good)), good);
  assert.equal(parsePending(null), null);
  assert.equal(parsePending("{"), null);
  assert.equal(parsePending(JSON.stringify({ ...good, key: "x" })), null);
  assert.equal(parsePending(JSON.stringify({ ...good, amountKobo: 1.5 })), null);
  assert.equal(parsePending(JSON.stringify({ ...good, kind: "loan" })), null);
});

test("idempotency keys are version 4 UUIDs", () => {
  const key = uuidFrom(new Uint8Array(16).fill(255));
  assert.match(key, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.throws(() => uuidFrom(new Uint8Array(15)));
});

test("M8.5: any write is read the same careful way", () => {
  assert.deepEqual(readAction(201, { id: "x" }), { kind: "ok", status: 201, body: { id: "x" } });
  assert.equal(readAction(204, null).kind, "ok");
  assert.deepEqual(readAction(0, null), { kind: "uncertain" });
  assert.deepEqual(readAction(502, null), { kind: "uncertain" });
  assert.equal(readAction(403, { code: "INVALID_PIN", attemptsRemaining: 2 }).kind, "refused");
  assert.deepEqual(readAction(428, { code: "PIN_SETUP_REQUIRED" }), {
    kind: "refused",
    text: "Create your transaction PIN first, in Profile › Security. It approves payments.",
    setUp: true,
  });
  assert.deepEqual(readAction(422, { code: "GOAL_NOT_EMPTY" }), { kind: "failed", text: "Withdraw everything from the goal before closing it." });
  assert.equal(problemText(422, { code: "LOAN_INELIGIBLE", reason: "TIER_REQUIRED" }), "Loans need Tier 2 · Plus or higher.");
  assert.match(problemText(422, { code: "PIN_INVALID", reason: "TOO_SIMPLE" }), /too easy/);
  assert.equal(problemText(403, { code: "REAUTH_FAILED" }), "That password isn’t right.");
});

test("M8.5: QR codes use the web's exact ZK1 format", () => {
  assert.equal(accountQrPayload("0804625193"), "ZK1:NGN:0804625193");
  assert.equal(parseAccountQr("ZK1:NGN:0804625193"), "0804625193");
  for (const bad of ["https://evil.example/ZK1:NGN:0804625193", "ZK1:NGN:080462519", "ZK2:NGN:0804625193", "ZK1:USD:0804625193"]) assert.equal(parseAccountQr(bad), null, bad);
  assert.throws(() => accountQrPayload("12"));
  assert.match(shareText("Ada", "0804625193"), /Simulation only/);
  assert.match(receiptText([["Amount", "₦1.00"]], "Transfer successful"), /Simulated receipt/);
});

test("practice meters: typed numbers and what each one does", () => {
  assert.equal(normalizeMeter("ZKM-1000-0001"), "ZKM-1000-0001");
  assert.equal(normalizeMeter(" zkm 1000 0003 "), "ZKM-1000-0003");
  assert.equal(normalizeMeter("45031234567"), null);
  assert.equal(Object.keys(meterScenario).length, 4);
  assert.match(meterScenario["ZKM-1000-0003"] ?? "", /always fails/);
  assert.match(reviewProblem(404, null, "bill"), /couldn’t find that meter/);
});
