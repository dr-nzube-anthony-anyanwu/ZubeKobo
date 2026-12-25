// Display helpers for the customer's real records (connected mode). Pure, so they are unit-tested.
// Java decides every figure; these only choose words, icons and the Lagos clock.

import type { IconName } from "../components/ui/iconNames.ts";
import type { StatementPage } from "./auth/native.ts";

export type StatementLine = StatementPage["items"][number];

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** Africa/Lagos is UTC+1 all year (no daylight saving), so the conversion needs no time-zone database. */
export function lagosTime(iso: string): string {
  const t = new Date(Date.parse(iso) + 60 * 60 * 1000);
  if (Number.isNaN(t.getTime())) return "";
  const hh = String(t.getUTCHours()).padStart(2, "0");
  const mm = String(t.getUTCMinutes()).padStart(2, "0");
  return `${t.getUTCDate()} ${MONTHS[t.getUTCMonth()]} ${t.getUTCFullYear()}, ${hh}:${mm}`;
}

const icons: Record<StatementLine["kind"], IconName> = {
  OPENING: "arrowDown",
  TRANSFER_OUT: "send",
  TRANSFER_IN: "arrowDown",
  BILL: "bolt",
  SAVINGS_DEPOSIT: "save",
  SAVINGS_WITHDRAWAL: "save",
  LOAN_DISBURSEMENT: "arrowDown",
  LOAN_REPAYMENT: "receipt",
};

const statusWords: Partial<Record<StatementLine["status"], string>> = {
  PENDING: "Pending · money reserved, not sent",
  DECLINED: "Declined · nothing moved",
  FAILED: "Failed · nothing moved",
};

export type LineView = { icon: IconName; title: string; detail: string; amountKobo: number; pending: boolean };

/** One statement line as the activity list shows it. A line that did not post is never shown as a debit. */
export function lineView(line: StatementLine): LineView {
  const status = statusWords[line.status];
  const parts = [status ?? line.detail ?? null, lagosTime(line.at)].filter(Boolean);
  const moved = line.status === "POSTED" && line.deltaKobo !== 0;
  return {
    icon: icons[line.kind],
    title: line.title,
    detail: parts.join(" · "),
    amountKobo: moved ? line.deltaKobo : -line.amountKobo,
    pending: !moved,
  };
}

/** "2026-12" → "December 2026". */
/** "2027-08-31" → "31 Aug 2027" (a calendar date, no time zone). Anything else is returned as it came. */
export function dayLabel(date: string): string {
  const m = /^([0-9]{4})-([0-9]{2})-([0-9]{2})$/.exec(date);
  const month = m ? MONTHS[Number(m[2]) - 1] : undefined;
  return m && month ? `${Number(m[3])} ${month} ${m[1]}` : date;
}

/**
 * The days of a statement month in Lagos: the 1st to the last day, or to today for this month (the
 * server refuses a period that ends in the future).
 */
export function monthRange(month: string, now: Date = new Date()): { from: string; to: string } {
  const [y, m] = month.split("-").map(Number) as [number, number];
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const today = lagosDay(now);
  const end = `${month}-${String(last).padStart(2, "0")}`;
  return { from: `${month}-01`, to: end > today ? today : end };
}

/** Today's date in Lagos (UTC+1), as YYYY-MM-DD. */
export function lagosDay(now: Date = new Date()): string {
  return new Date(now.getTime() + 60 * 60 * 1000).toISOString().slice(0, 10);
}

export function monthLabel(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return y && m && m >= 1 && m <= 12 ? `${MONTH_NAMES[m - 1]} ${y}` : month;
}

/** "2026-01" shifted by -1 → "2025-12". */
export function shiftMonth(month: string, by: number): string {
  const [y, m] = month.split("-").map(Number);
  const index = (y ?? 0) * 12 + ((m ?? 1) - 1) + by;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}`;
}

/** The current Lagos month, "YYYY-MM". */
export function lagosMonth(now: Date = new Date()): string {
  const t = new Date(now.getTime() + 60 * 60 * 1000);
  return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, "0")}`;
}
