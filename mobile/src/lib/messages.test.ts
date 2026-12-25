import assert from "node:assert/strict";
import { test } from "node:test";

import { describe as words } from "./messages.ts";

const base = { id: "00000000-0000-4000-8000-000000000001", amountKobo: null, detail: null, at: "2026-12-25T10:00:00Z", read: false };

test("M8.5: inbox messages use the web's words and open the right screen", () => {
  assert.deepEqual(words({ ...base, source: "PAYMENTS", kind: "TRANSFER_RECEIVED", amountKobo: 150_000, detail: "From Ada" }), {
    text: "You received ₦1,500.00 · From Ada",
    icon: "arrowDown",
    href: "/payments",
  });
  assert.equal(words({ ...base, source: "VERIFY", kind: "APPROVED", detail: "TIER_2" }).text, "Verification approved · you are now Tier 2 · Plus");
  assert.equal(words({ ...base, source: "VERIFY", kind: "REJECTED", detail: "TIER_2 · POOR_QUALITY" }).text, "Verification not approved · the sample selfie is too dark");
  assert.equal(words({ ...base, source: "SECURITY", kind: "APPROVED", detail: null }).text, "Payment approved");
  assert.equal(words({ ...base, source: "SECURITY", kind: "FROZEN" }).href, "/security");
  assert.equal(words({ ...base, source: "REMINDER", kind: "LOAN_OVERDUE", amountKobo: 100_000 }).href, "/loans");
});
