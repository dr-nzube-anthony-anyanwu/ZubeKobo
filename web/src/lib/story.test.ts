// Run with `npm test`. The homepage story and the practice formats.
import assert from "node:assert/strict";
import { test } from "node:test";
import { mask, problem, simulatesFailure } from "./practice.ts";
import { availableAfter, insightMonths, momentAt, tiers } from "./story.ts";

test("the payday story adds up: 100k, 90k, 65k, 45k with 20k held, then 65k", () => {
  assert.deepEqual(availableAfter, [10_000_000, 9_000_000, 6_500_000, 4_500_000, 6_500_000]);
  assert.equal(momentAt(3).heldKobo, 2_000_000);
  // The hold is reserved, not spent: available plus held equals the balance before the transfer.
  assert.equal((availableAfter[3] ?? 0) + momentAt(3).heldKobo, availableAfter[2]);
  assert.equal(momentAt(4).heldKobo, 0);
});

test("the insight examples match their sentences", () => {
  const sum = (w: readonly number[]) => w.reduce((a, b) => a + b, 0);
  assert.equal(sum(insightMonths.November.weeks), 800_000);
  assert.equal(sum(insightMonths.December.weeks), 1_000_000);
  assert.equal(Math.max(...insightMonths.November.weeks), 300_000);
  assert.equal(insightMonths.November.weeks.indexOf(300_000), 3);
});

test("tier figures follow the Verify policy", () => {
  assert.deepEqual(tiers.map((t) => [t.perPaymentKobo, t.dailyKobo]), [
    [2_500_000, 5_000_000], [10_000_000, 20_000_000], [50_000_000, 100_000_000],
  ]);
});

test("practice formats give exact guidance and refuse real-looking numbers", () => {
  assert.equal(problem("practiceCode", "ZK-NIN-4826"), null);
  assert.match(problem("practiceCode", "12345678901") ?? "", /real NIN/);
  assert.match(problem("practiceCode", " ZK-NIN-4826") ?? "", /spaces/);
  assert.match(problem("practiceCode", "ZK-BVN-4826") ?? "", /ZK-NIN-/);
  assert.match(problem("alias", "Amara") ?? "", /Demo-/);
  assert.equal(problem("street", "Crescent"), null);
  assert.equal(problem("unit", "0") === null, false);
  assert.equal(mask("ZK-NIN-4826"), "ZK-NIN-••26");
  assert.equal(mask("ZK-BILL-8041"), "ZK-BILL-••41");
  assert.equal(simulatesFailure("ZK-ID-0000"), true);
  assert.equal(simulatesFailure("ZK-ID-1000"), false);
});
