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
