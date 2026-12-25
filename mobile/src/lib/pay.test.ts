import assert from "node:assert/strict";
import { test } from "node:test";

import { declineText, normalizeAccountNumber, parsePending, readConfirm, refusal, reviewProblem, toKobo, uuidFrom } from "./pay.ts";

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
