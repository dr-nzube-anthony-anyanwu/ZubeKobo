// Phase H. An account number is ten ASCII digits kept as a string: never parsed as a number, so the
// leading zero of "0804625193" survives everywhere, including copies and QR codes. Java checks again.

const TEN = /^[0-9]{10}$/;
const GROUPED = /^[0-9]{3} [0-9]{3} [0-9]{4}$/;
const QR = /^ZK1:NGN:([0-9]{10})$/;

/**
 * What a customer typed or pasted, as ten digits, or null. Accepts bare digits or the displayed
 * grouping ("080 462 5193") with spaces around it. Rejects other separators, signs, exponents,
 * non-ASCII digits and anything shorter or longer.
 */
export function normalizeAccountNumber(input: string): string | null {
  const text = input.trim();
  if (TEN.test(text)) return text;
  if (GROUPED.test(text)) return text.replaceAll(" ", "");
  return null;
}

/** "0804625193" → "080 462 5193" (for reading aloud and checking by eye). */
export function formatAccountNumber(number: string): string {
  return TEN.test(number) ? `${number.slice(0, 3)} ${number.slice(3, 6)} ${number.slice(6)}` : number;
}

/** The personal QR payload: version, currency and number only. No name, amount, URL or token. */
export function accountQrPayload(number: string): string {
  if (!TEN.test(number)) throw new Error("Not an account number");
  return `ZK1:NGN:${number}`;
}

/** The number inside a scanned code, only for this exact format. URLs and anything else give null. */
export function parseAccountQr(text: string): string | null {
  const match = QR.exec(text);
  return match ? (match[1] ?? null) : null;
}

/** What a customer can paste into a message. Always says it is a simulation. */
export function shareText(name: string, number: string): string {
  return `Send to ${name} on ZubeKobo\nAccount number ${number}\nSimulation only. Use within ZubeKobo. No real money moves.`;
}
