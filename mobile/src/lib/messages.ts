// M8.5: plain words for inbox messages and security events, the same as the web (web/src/pages/inbox.tsx
// and web/src/lib/approval.ts). Pure, so they can be tested.

import type { components } from "./api/openapi.d.ts";
import type { IconName } from "../components/ui/iconNames.ts";
import { formatKobo } from "./money.ts";

export type Message = components["schemas"]["Message"];

export const tierNames: Record<string, string> = { UNVERIFIED: "Unverified", TIER_1: "Tier 1 · Basic", TIER_2: "Tier 2 · Plus", TIER_3: "Tier 3 · Enhanced" };

const reasonText: Record<string, string> = {
  NAME_MISMATCH: "the sample name does not match your profile",
  DOCUMENT_EXPIRED: "the sample document has expired",
  POOR_QUALITY: "the sample selfie is too dark",
  STALE_DOCUMENT: "the sample bill is more than three months old",
  ADDRESS_MISMATCH: "the bill is for a different address",
  STALE_APPLICATION: "your tier changed while it was waiting",
};

export const eventWords: Record<string, string> = {
  PIN_CREATED: "Transaction PIN created",
  PIN_CHANGED: "Transaction PIN changed",
  PIN_RESET: "New PIN chosen after a reset",
  PIN_WARNING: "Three wrong PIN attempts",
  LOCKED: "Approvals locked",
  FROZEN: "Outgoing payments frozen",
  UNFROZEN: "Outgoing payments unfrozen",
  RECOVERY_REQUESTED: "PIN reset requested",
  RECOVERY_APPROVED: "PIN reset approved",
  RECOVERY_REJECTED: "PIN reset not approved",
  PASSKEY_ADDED: "Passkey added",
  PASSKEY_REMOVED: "Passkey removed",
  SESSION_REVOKED: "A session was ended",
  SIGNED_OUT_EVERYWHERE: "Signed out everywhere",
  HELD_FOR_REVIEW: "Transfer held for a quick check",
  REVIEW_RELEASED: "Held transfer checked and sent",
  REVIEW_REJECTED: "Held transfer not sent",
  REVIEW_CANCELLED: "You cancelled a held transfer",
  APPROVED: "Payment approved",
};

/** Words, an icon and the screen to open for one message. */
export function describe(m: Message): { text: string; icon: IconName; href: string } {
  const amount = m.amountKobo ? formatKobo(m.amountKobo) : "";
  const parts = (m.detail ?? "").split(" · ");
  const more = m.detail ? ` · ${m.detail}` : "";
  // Security alerts first: their kinds can share names with Verify's.
  if (m.source === "SECURITY") {
    const words = eventWords[m.kind] ?? "Security update";
    return { text: m.detail ? `${words} · ${m.detail}` : words, icon: "shield", href: "/security" };
  }
  switch (m.kind) {
    case "TRANSFER_RECEIVED":
      return { text: `You received ${amount}${more}`, icon: "arrowDown", href: "/payments" };
    case "BILL_PAID":
      return { text: `Your electricity payment of ${amount} is complete${more}`, icon: "bolt", href: "/payments" };
    case "BILL_FAILED":
      return { text: `Bill payment failed · ${amount} returned to your wallet${more}`, icon: "bolt", href: "/payments" };
    case "APPROVED":
      return { text: `Verification approved · you are now ${tierNames[parts[0] ?? ""] ?? parts[0]}`, icon: "shield", href: "/verify" };
    case "REJECTED":
      return { text: `Verification not approved · ${reasonText[parts[1] ?? ""] ?? "please try another option"}`, icon: "shield", href: "/verify" };
    case "LOAN_DUE":
      return { text: `Loan repayment of ${amount} due soon${more}`, icon: "loan", href: "/loans" };
    case "LOAN_OVERDUE":
      return { text: `Loan repayment of ${amount} is overdue${more}`, icon: "loan", href: "/loans" };
    default:
      return { text: m.kind, icon: "bell", href: "/home" };
  }
}
