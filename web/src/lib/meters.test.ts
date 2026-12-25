import assert from "node:assert/strict";
import { test } from "node:test";
import { meterScenario, normalizeMeter } from "./meters.ts";

test("a typed meter number is read in the practice format only", () => {
  assert.equal(normalizeMeter("ZKM-1000-0001"), "ZKM-1000-0001");
  assert.equal(normalizeMeter(" zkm 1000 0003 "), "ZKM-1000-0003");
  assert.equal(normalizeMeter("45031234567"), null);
  assert.equal(normalizeMeter("ZKM-100-0001"), null);
});

test("every seeded practice meter says what it does", () => {
  assert.equal(Object.keys(meterScenario).length, 4);
  assert.match(meterScenario["ZKM-1000-0003"] ?? "", /always fails/);
});
