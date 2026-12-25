// M8.4: the phone's money rules, kept pure so they can be tested without a phone. Java decides every
// payment; this file only reads amounts, words the answers the way the web does, and records which
// confirmation is still waiting for an answer.

import type { components } from "./api/openapi.d.ts";
import { formatKobo } from "./money.ts";

export type TransferReview = components["schemas"]["TransferReview"];
export type TransferReceipt = components["schemas"]["RegisteredReceipt"];
export type BillReview = components["schemas"]["BillReview"];
export type BillReceipt = components["schemas"]["BillReceipt"];
export type BillCatalogue = components["schemas"]["BillCatalogue"];
export type BeneficiaryList = components["schemas"]["BeneficiaryList"];

/** The largest single amount the server accepts for a transfer review (₦1 billion). */
const MAX_KOBO = 100_000_000_000;

/**
 * Naira typed by a person ("1,500", "₦2500.5", "20 000") to integer kobo, or null. At most two
 * decimal places; never a float on the way.
 */
export function toKobo(text: string): number | null {
  const cleaned = text.replace(/[₦\s,]/g, "");
  const match = /^([0-9]{1,10})(?:\.([0-9]{1,2}))?$/.exec(cleaned);
  if (!match) return null;
  const naira = Number(match[1]);
  const kobo = Number((match[2] ?? "").padEnd(2, "0"));
  const total = naira * 100 + kobo;
  return total >= 1 && total <= MAX_KOBO ? total : null;
}

/** Ten digits from "080 462 5193" or "080-462-5193"; null otherwise. */
export function normalizeAccountNumber(text: string): string | null {
  const digits = text.replace(/[\s-]/g, "");
  return /^[0-9]{10}$/.test(digits) ? digits : null;
}

export const PIN_SHAPE = /^[0-9]{6}$/;

type Problem = { code?: string; attemptsRemaining?: number; warning?: boolean; retryAt?: string; recoveryRequired?: boolean; reason?: string };

/** Lagos clock time for a lock that ends, "14:05". */
function lagosClock(iso: string): string {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return "15 minutes";
  const lagos = new Date(at.getTime() + 60 * 60 * 1000);
  return `${String(lagos.getUTCHours()).padStart(2, "0")}:${String(lagos.getUTCMinutes()).padStart(2, "0")}`;
}

/**
 * Words for an approval refusal (nothing was sent), as on the web. Null when the answer is not one.
 * setUp: the customer has no PIN yet (created on the website, in Security).
 */
export function refusal(status: number, body: unknown): { text: string; code: string; setUp?: boolean; locked?: boolean } | null {
  const data = (body ?? {}) as Problem;
  switch (data.code) {
    case "INVALID_PIN": {
      const left = data.attemptsRemaining;
      if (left === undefined) return { code: data.code, text: "That PIN isn’t right. Nothing was sent." };
      const tries = data.warning
        ? `Careful: ${left} ${left === 1 ? "try" : "tries"} left before approvals lock for 15 minutes.`
        : `${left} tries left.`;
      return { code: data.code, text: `That PIN isn’t right. ${tries} Nothing was sent.` };
    }
    case "TEMPORARILY_LOCKED":
      return {
        code: data.code,
        locked: true,
        text: data.recoveryRequired
          ? "Approvals are locked after repeated wrong attempts. Ask for a PIN reset in Security on the website."
          : `Approvals are locked after five wrong attempts. Try again after ${data.retryAt ? lagosClock(data.retryAt) : "15 minutes"}. Nothing was sent.`,
      };
    case "FROZEN":
      return { code: data.code, text: "Outgoing payments are frozen. Unfreeze them in Security on the website. Money can still come in." };
    case "PIN_SETUP_REQUIRED":
      return { code: data.code, setUp: true, text: "Create your transaction PIN first, in Security on the website. It approves payments." };
    case "SECURITY_UNAVAILABLE":
      return { code: data.code, text: "Approvals are unavailable right now, so nothing was sent. Please try again later." };
    default:
      return status === 403 && data.code === "APPROVAL_REQUIRED" ? { code: data.code, text: "Approve this with your PIN." } : null;
  }
}

/** Why Java declined a payment, in the web's words. */
export function declineText(reason: string | null | undefined, limits?: { remainingKobo?: number; perPaymentKobo?: number }): string {
  switch (reason) {
    case "LIMIT_UNVERIFIED":
      return "Finish setup on the website to start sending money.";
    case "LIMIT_SINGLE":
      return limits?.perPaymentKobo !== undefined
        ? `That is more than your per-payment limit of ${formatKobo(limits.perPaymentKobo)}.`
        : "That is more than your per-payment limit.";
    case "LIMIT_DAILY":
      return limits?.remainingKobo !== undefined
        ? `That would go over your daily limit. You can still send ${formatKobo(limits.remainingKobo)} today.`
        : "That would go over your daily limit.";
    case "INSUFFICIENT_FUNDS":
      return "You do not have enough in your wallet for that payment.";
    default:
      return "That payment was declined.";
  }
}

/** Words for a refused review (before any PIN). */
export function reviewProblem(status: number, body: unknown, kind: "transfer" | "bill"): string {
  const data = (body ?? {}) as Problem;
  if (kind === "transfer" && status === 404) return "We couldn’t confirm this ZubeKobo account. Check the number and try again.";
  if (data.code === "SELF_TRANSFER") return "That is your own account number. Enter someone else’s.";
  if (data.code === "RATE_LIMITED" || status === 429) return "Too many lookups. Please wait a few minutes and try again.";
  if (data.code === "TIER_REQUIRED") return "Finish setup on the website to start sending money.";
  if (status === 404) return "Bills aren’t available right now. Your wallet is unaffected.";
  if (status >= 500 || status === 0) return "ZubeKobo is busy right now. Nothing was sent. Please try again.";
  return kind === "transfer" ? "We could not prepare that transfer. Check the details and try again." : "We could not prepare that bill payment. Check the details and try again.";
}

export type Outcome<R> =
  /** A definite answer about the money: posted, held by Shield, pending, failed or declined. */
  | { kind: "receipt"; receipt: R; replay: boolean }
  /** Approval refused: nothing was sent and the same review can be approved again. */
  | { kind: "refused"; text: string; setUp: boolean; locked: boolean }
  /** The review expired before it was used. Nothing was sent. */
  | { kind: "expired" }
  /** No answer we can trust (lost connection, timeout, server busy): ask again with the same key. */
  | { kind: "uncertain" }
  /** Any other definite refusal (already used, unknown review). Nothing new was sent. */
  | { kind: "failed"; text: string };

/**
 * Reads the answer to a confirmation. status 0 means no answer arrived at all. Only a definite answer
 * may clear the stored key; "uncertain" keeps it so a retry repeats the same request.
 */
export function readConfirm<R extends { state: string }>(status: number, body: unknown): Outcome<R> {
  if (status === 0 || status >= 500) {
    const refused = refusal(status, body);
    if (refused && status === 503) return { kind: "refused", text: refused.text, setUp: false, locked: false };
    return { kind: "uncertain" };
  }
  const refused = refusal(status, body);
  if (refused) return { kind: "refused", text: refused.text, setUp: !!refused.setUp, locked: !!refused.locked };
  const data = (body ?? {}) as Partial<R> & Problem;
  if ([200, 201, 202, 422].includes(status) && typeof data.state === "string") {
    return { kind: "receipt", receipt: data as R, replay: status === 200 };
  }
  if (data.code === "INTENT_EXPIRED") return { kind: "expired" };
  if (status === 409) return { kind: "failed", text: "That review was already used. Check Activity before you try again." };
  if (status === 404) return { kind: "failed", text: "That review is no longer available. Nothing was sent." };
  return { kind: "failed", text: "That payment could not be completed. Nothing was sent." };
}

/** A confirmation sent (or about to be) whose answer is not known yet. Kept in secure storage. */
export type PendingPayment = {
  kind: "transfer" | "bill";
  username: string;
  intentId: string;
  key: string;
  amountKobo: number;
  /** Who or what is being paid, for the reminder ("Ada Obi", "Sample Household A"). */
  payee: string;
  savedAt: string;
};

export interface PendingStore {
  get(): Promise<PendingPayment | null>;
  set(pending: PendingPayment): Promise<void>;
  clear(): Promise<void>;
}

/** Reads a stored reminder, refusing anything that is not exactly what this app wrote. */
export function parsePending(text: string | null): PendingPayment | null {
  if (!text) return null;
  try {
    const value = JSON.parse(text) as Partial<PendingPayment>;
    const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if ((value.kind !== "transfer" && value.kind !== "bill") || typeof value.username !== "string"
      || typeof value.intentId !== "string" || !uuid.test(value.intentId) || typeof value.key !== "string" || !uuid.test(value.key)
      || typeof value.amountKobo !== "number" || !Number.isSafeInteger(value.amountKobo) || typeof value.payee !== "string"
      || typeof value.savedAt !== "string") return null;
    return value as PendingPayment;
  } catch {
    return null;
  }
}

/** A version 4 UUID for an Idempotency-Key, from the given random bytes (16). */
export function uuidFrom(bytes: Uint8Array): string {
  if (bytes.length !== 16) throw new Error("16 bytes needed");
  const b = Array.from(bytes);
  b[6] = (b[6]! & 0x0f) | 0x40;
  b[8] = (b[8]! & 0x3f) | 0x80;
  const hex = b.map((x) => x.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
