// Display only. Amounts arrive from Java as integer kobo and are never rounded or recalculated here.
const naira = new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN" });
const whole = new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN", maximumFractionDigits: 0 });

/** 7500000 → "₦75,000.00" */
export function formatKobo(kobo: number): string {
  return naira.format(kobo / 100);
}

/** Signed: 500000 → "+₦5,000.00", -500000 → "−₦5,000.00" (true minus sign). */
export function formatDelta(kobo: number): string {
  if (kobo === 0) return formatKobo(0);
  return (kobo > 0 ? "+" : "\u2212") + formatKobo(Math.abs(kobo));
}

/** For the homepage example only: 2000000 → "₦20,000". */
export function formatWhole(kobo: number): string {
  return whole.format(kobo / 100);
}

const lagosDate = new Intl.DateTimeFormat("en-NG", { timeZone: "Africa/Lagos", dateStyle: "medium" });
const lagosDateTime = new Intl.DateTimeFormat("en-NG", {
  timeZone: "Africa/Lagos",
  dateStyle: "medium",
  timeStyle: "short",
});

export function formatDate(iso: string): string {
  // Calendar dates (2026-12-24) are Lagos days already; read them at Lagos noon so they never shift.
  const value = /^\d{4}-\d{2}-\d{2}$/.test(iso) ? new Date(iso + "T12:00:00+01:00") : new Date(iso);
  return lagosDate.format(value);
}

export function formatDateTime(iso: string): string {
  return lagosDateTime.format(new Date(iso));
}

const lagosTime = new Intl.DateTimeFormat("en-NG", { timeZone: "Africa/Lagos", timeStyle: "short" });

export function formatTime(iso: string): string {
  return lagosTime.format(new Date(iso));
}

/**
 * Naira text to integer kobo without floating point, exactly as the current pages do:
 * "20,000.5" → 2000050. Null for anything else (zero, negatives, three decimals, letters).
 * Java validates the amount again; this only catches typing mistakes early.
 */
export function toKobo(text: string): number | null {
  const clean = text.replace(/[,\s₦]/g, "");
  const match = /^(\d{1,12})(?:\.(\d{1,2}))?$/.exec(clean);
  if (!match) return null;
  const kobo = Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
  return Number.isSafeInteger(kobo) && kobo > 0 ? kobo : null;
}
