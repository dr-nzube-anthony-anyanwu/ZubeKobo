// Run with `npm test` (Node's built-in test runner; Node 24 runs TypeScript directly).
import assert from "node:assert/strict";
import { test } from "node:test";
import { formatDelta, formatKobo, toKobo } from "./money.ts";

test("naira text becomes integer kobo without floating point", () => {
  assert.equal(toKobo("5000"), 500_000);
  assert.equal(toKobo("5,000"), 500_000);
  assert.equal(toKobo("₦ 5,000.5"), 500_050);
  assert.equal(toKobo("20,000.50"), 2_000_050);
  assert.equal(toKobo("0.01"), 1);
  assert.equal(toKobo("0.29"), 29); // 0.29 * 100 is 28.999… in floating point
  assert.equal(toKobo("999999999999.99"), 99_999_999_999_999);
});

test("anything else is refused before it reaches Java", () => {
  for (const bad of ["", "0", "0.00", "-5", "5.001", "1e3", "abc", "5.", ".5", "1234567890123", "5 000 x"]) {
    assert.equal(toKobo(bad), null, bad);
  }
});

test("amounts display with two decimals and a true minus sign", () => {
  assert.equal(formatKobo(500_000), "₦5,000.00");
  assert.equal(formatDelta(-500_000), "\u2212₦5,000.00");
  assert.equal(formatDelta(1), "+₦0.01");
});
