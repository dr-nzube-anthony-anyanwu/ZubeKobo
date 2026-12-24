import assert from "node:assert/strict";
import { test } from "node:test";
import { accountQrPayload, formatAccountNumber, normalizeAccountNumber, parseAccountQr, shareText } from "./accountNumber.ts";

test("bare digits and the displayed grouping are accepted, leading zeros kept", () => {
  assert.equal(normalizeAccountNumber("0804625193"), "0804625193");
  assert.equal(normalizeAccountNumber("080 462 5193"), "0804625193");
  assert.equal(normalizeAccountNumber("  080 462 5193 \n"), "0804625193");
  assert.equal(normalizeAccountNumber("0000000001"), "0000000001");
});

test("every other shape is refused", () => {
  for (const bad of [
    "", "080462519", "08046251930", "080-462-5193", "080  462 5193", "0804 625 193", "+804625193", "-804625193",
    "8.04625193e9", "804625193e1", "0804625193.0", "０８０４６２５１９３", "٠٨٠٤٦٢٥١٩٣", "080462519a", "ZK1:NGN:0804625193",
  ]) {
    assert.equal(normalizeAccountNumber(bad), null, JSON.stringify(bad));
  }
});

test("display grouping is three, three and four digits", () => {
  assert.equal(formatAccountNumber("0804625193"), "080 462 5193");
});

test("QR codes round-trip only in the exact ZK1 format", () => {
  const payload = accountQrPayload("0804625193");
  assert.equal(payload, "ZK1:NGN:0804625193");
  assert.equal(parseAccountQr(payload), "0804625193");
  for (const foreign of [
    "ZK2:NGN:0804625193", "ZK1:USD:0804625193", "ZK1:NGN:804625193", "ZK1:NGN:08046251930", "zk1:ngn:0804625193",
    "https://example.com/?n=0804625193", "ZK1:NGN:0804625193\n", " ZK1:NGN:0804625193", "ZK1:NGN:0804625193;pay=5000",
    "javascript:alert(1)", "0804625193",
  ]) {
    assert.equal(parseAccountQr(foreign), null, JSON.stringify(foreign));
  }
  assert.throws(() => accountQrPayload("804625193"));
});

test("shared details always say they are simulated", () => {
  const text = shareText("Anthony Anyanwu", "0804625193");
  assert.match(text, /Account number 0804625193/);
  assert.match(text, /Simulation only\. Use within ZubeKobo\. No real money moves\./);
});
