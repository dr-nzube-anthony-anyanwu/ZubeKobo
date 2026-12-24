import assert from "node:assert/strict";
import { test } from "node:test";

import { initialPreview, previewReducer, totalsOf, type PreviewAction, type PreviewState } from "./preview.ts";
import { allocationInsight, AVAILABLE_KOBO, OPENING_KOBO, ELECTRICITY_KOBO, SAVED_KOBO, laptopGoal } from "./story.ts";

const run = (actions: PreviewAction[], from: PreviewState = initialPreview) => actions.reduce(previewReducer, from);
const sum = (s: PreviewState) => {
  const t = totalsOf(s);
  return t.availableKobo + t.heldKobo;
};

test("the story adds up to ₦65,000 available and ₦25,000 saved", () => {
  assert.equal(AVAILABLE_KOBO, 6_500_000);
  assert.equal(OPENING_KOBO - ELECTRICITY_KOBO - SAVED_KOBO, AVAILABLE_KOBO);
  assert.deepEqual(totalsOf(initialPreview), { availableKobo: 6_500_000, heldKobo: 0, savedKobo: 2_500_000 });
  assert.equal(allocationInsight.split.reduce((n, p) => n + p.kobo, 0), OPENING_KOBO);
  assert.equal((laptopGoal.savedKobo * 100) / OPENING_KOBO, 25);
});

test("a preview hold reserves ₦20,000 without touching savings", () => {
  const held = run([{ type: "hold" }]);
  assert.deepEqual(totalsOf(held), { availableKobo: 4_500_000, heldKobo: 2_000_000, savedKobo: 2_500_000 });
  assert.equal(sum(held), AVAILABLE_KOBO);
});

test("cancelling returns availability to ₦65,000", () => {
  assert.deepEqual(totalsOf(run([{ type: "hold" }, { type: "cancelHold" }])), totalsOf(initialPreview));
});

test("rapid repeated taps never reserve twice or release twice", () => {
  const taps: PreviewAction[] = [
    { type: "hold" }, { type: "hold" }, { type: "hold" }, { type: "toggleHidden" }, { type: "hold" },
    { type: "cancelHold" }, { type: "cancelHold" }, { type: "hold" }, { type: "hold" },
  ];
  let state = initialPreview;
  for (const tap of taps) {
    state = previewReducer(state, tap);
    assert.equal(sum(state), AVAILABLE_KOBO, `totals drifted after ${tap.type}`);
    assert.equal(totalsOf(state).savedKobo, SAVED_KOBO);
    assert.ok(totalsOf(state).heldKobo === 0 || totalsOf(state).heldKobo === 2_000_000);
  }
  assert.equal(totalsOf(state).heldKobo, 2_000_000);
});

test("a duplicate hold returns the same state object, so screens do not re-render", () => {
  const held = run([{ type: "hold" }]);
  assert.equal(previewReducer(held, { type: "hold" }), held);
  assert.equal(previewReducer(initialPreview, { type: "cancelHold" }), initialPreview);
});

test("hiding the balance changes nothing else", () => {
  const hidden = run([{ type: "hold" }, { type: "toggleHidden" }]);
  assert.equal(hidden.hidden, true);
  assert.deepEqual(totalsOf(hidden), totalsOf(run([{ type: "hold" }])));
});

test("fixture states drop a hold, refuse new ones, and retry restores sample data", () => {
  for (const status of ["loading", "empty", "error"] as const) {
    const s = run([{ type: "hold" }, { type: "setStatus", status }]);
    assert.equal(s.status, status);
    assert.equal(s.held, false);
    assert.equal(previewReducer(s, { type: "hold" }), s);
    const back = previewReducer(s, { type: "retry" });
    assert.equal(back.status, "ready");
    assert.deepEqual(totalsOf(back), totalsOf(initialPreview));
  }
});

test("exit resets everything", () => {
  const busy = run([{ type: "hold" }, { type: "toggleHidden" }, { type: "setStatus", status: "error" }]);
  assert.deepEqual(previewReducer(busy, { type: "reset" }), initialPreview);
});
