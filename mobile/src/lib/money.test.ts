import assert from "node:assert/strict";
import { test } from "node:test";

import { formatKobo, groupAccountNumber, maskAccountNumber, percentOf, spokenKobo } from "./money.ts";

test("formats integer kobo as naira with two decimals", () => {
  assert.equal(formatKobo(6_500_000), "₦65,000.00");
  assert.equal(formatKobo(10_000_000), "₦100,000.00");
  assert.equal(formatKobo(0), "₦0.00");
  assert.equal(formatKobo(5), "₦0.05");
  assert.equal(formatKobo(-1_000_000), "-₦10,000.00");
  assert.equal(formatKobo(9_000_000_000_000_000), "₦90,000,000,000,000.00");
});

test("refuses amounts that are not safe integers", () => {
  assert.throws(() => formatKobo(1.5), RangeError);
  assert.throws(() => formatKobo(Number.MAX_SAFE_INTEGER + 1), RangeError);
  assert.throws(() => spokenKobo(Number.NaN), RangeError);
});

test("gives screen readers words, not the naira sign", () => {
  assert.equal(spokenKobo(6_500_000), "65,000 naira");
  assert.equal(spokenKobo(150), "1 naira 50 kobo");
  assert.equal(spokenKobo(-2_000_000), "minus 20,000 naira");
});

test("keeps the leading zero of a ten-digit account number", () => {
  assert.equal(groupAccountNumber("0418275193"), "041 827 5193");
  assert.equal(maskAccountNumber("0418275193"), "•••• 5193");
  assert.throws(() => groupAccountNumber("418275193"), RangeError);
  assert.throws(() => maskAccountNumber("04182751930"), RangeError);
});

test("percentages are whole and bounded", () => {
  assert.equal(percentOf(2_500_000, 10_000_000), 25);
  assert.equal(percentOf(1, 3), 33);
  assert.equal(percentOf(20, 10), 100);
  assert.equal(percentOf(5, 0), 0);
});
