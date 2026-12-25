import assert from "node:assert/strict";
import { test } from "node:test";

import { dayLabel, lagosDay, lagosMonth, monthRange, lagosTime, lineView, monthLabel, shiftMonth, type StatementLine } from "./records.ts";

const line = (over: Partial<StatementLine>): StatementLine => ({
  id: "00000000-0000-4000-8000-000000000001",
  kind: "TRANSFER_OUT",
  status: "POSTED",
  amountKobo: 500_000,
  deltaKobo: -500_000,
  title: "To Emeka",
  detail: "•••• 7731",
  reference: "ZK-1",
  at: "2026-12-25T12:22:00Z",
  ...over,
});

test("Lagos time is UTC+1 all year", () => {
  assert.equal(lagosTime("2026-12-25T12:22:00Z"), "25 Dec 2026, 13:22");
  assert.equal(lagosTime("2026-12-31T23:30:00Z"), "1 Jan 2027, 00:30");
  assert.equal(lagosTime("2026-06-01T08:05:00Z"), "1 Jun 2026, 09:05");
  assert.equal(lagosTime("not a date"), "");
});

test("posted lines show their signed change; others are never shown as a debit", () => {
  assert.deepEqual(lineView(line({})), { icon: "send", title: "To Emeka", detail: "•••• 7731 · 25 Dec 2026, 13:22", amountKobo: -500_000, pending: false });
  assert.equal(lineView(line({ kind: "TRANSFER_IN", deltaKobo: 500_000 })).amountKobo, 500_000);
  const pending = lineView(line({ kind: "BILL", status: "PENDING", deltaKobo: 0 }));
  assert.equal(pending.pending, true);
  assert.match(pending.detail, /^Pending · money reserved, not sent/);
  assert.match(lineView(line({ status: "DECLINED", deltaKobo: 0 })).detail, /^Declined · nothing moved/);
  assert.equal(lineView(line({ kind: "SAVINGS_DEPOSIT" })).icon, "save");
  assert.equal(lineView(line({ detail: null })).detail, "25 Dec 2026, 13:22");
});

test("months are labelled and shifted across years", () => {
  assert.equal(monthLabel("2026-12"), "December 2026");
  assert.equal(shiftMonth("2026-01", -1), "2025-12");
  assert.equal(shiftMonth("2026-12", 1), "2027-01");
  assert.equal(shiftMonth("2026-12", -12), "2025-12");
  assert.equal(lagosMonth(new Date("2026-12-31T23:30:00Z")), "2027-01");
});

test("calendar dates read as day, month and year", () => {
  assert.equal(dayLabel("2027-08-31"), "31 Aug 2027");
  assert.equal(dayLabel("2026-01-05"), "5 Jan 2026");
  assert.equal(dayLabel("2026-13-01"), "2026-13-01");
  assert.equal(dayLabel("soon"), "soon");
});

test("a statement month runs from the 1st to its last day, or to today in Lagos", () => {
  const now = new Date("2026-12-25T10:00:00Z");
  assert.deepEqual(monthRange("2026-11", now), { from: "2026-11-01", to: "2026-11-30" });
  assert.deepEqual(monthRange("2026-12", now), { from: "2026-12-01", to: "2026-12-25" });
  assert.deepEqual(monthRange("2024-02", now), { from: "2024-02-01", to: "2024-02-29" });
  assert.equal(lagosDay(new Date("2026-12-31T23:30:00Z")), "2027-01-01");
});
