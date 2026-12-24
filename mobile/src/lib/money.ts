// Money helpers for the M8.1 preview. Amounts are integer kobo (1 naira = 100 kobo), never floats,
// matching the API and the web app. Formatting is done by hand so every phone shows the same text,
// whatever Intl support its JavaScript engine has.

function assertKobo(kobo: number): void {
  if (!Number.isSafeInteger(kobo)) throw new RangeError(`Amount must be a safe integer in kobo, got ${kobo}`);
}

function groupThousands(digits: string): string {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

/** 6_500_000 → "₦65,000.00"; -1_000_000 → "-₦10,000.00". */
export function formatKobo(kobo: number): string {
  assertKobo(kobo);
  const sign = kobo < 0 ? "-" : "";
  const abs = Math.abs(kobo);
  const naira = Math.floor(abs / 100);
  const rest = String(abs % 100).padStart(2, "0");
  return `${sign}₦${groupThousands(String(naira))}.${rest}`;
}

/** What a screen reader should say: 6_500_000 → "65,000 naira"; 150 → "1 naira 50 kobo". */
export function spokenKobo(kobo: number): string {
  assertKobo(kobo);
  const sign = kobo < 0 ? "minus " : "";
  const abs = Math.abs(kobo);
  const naira = Math.floor(abs / 100);
  const rest = abs % 100;
  const nairaPart = `${groupThousands(String(naira))} naira`;
  return rest === 0 ? `${sign}${nairaPart}` : `${sign}${nairaPart} ${rest} kobo`;
}

/** Whole-number percentage of part in total, for progress labels (25 for 2_500_000 of 10_000_000). */
export function percentOf(part: number, total: number): number {
  assertKobo(part);
  assertKobo(total);
  if (total <= 0) return 0;
  return Math.min(100, Math.max(0, Math.round((part * 100) / total)));
}

/** A ten-digit account number is text, so a leading zero survives. "0418275193" → "041 827 5193". */
export function groupAccountNumber(accountNumber: string): string {
  if (!/^[0-9]{10}$/.test(accountNumber)) throw new RangeError("An account number is exactly ten digits");
  return `${accountNumber.slice(0, 3)} ${accountNumber.slice(3, 6)} ${accountNumber.slice(6)}`;
}

/** Hidden form shows only the last four digits, as the web app does: "•••• 5193". */
export function maskAccountNumber(accountNumber: string): string {
  groupAccountNumber(accountNumber);
  return `•••• ${accountNumber.slice(-4)}`;
}

export const HIDDEN_AMOUNT = "₦ ••••••";
