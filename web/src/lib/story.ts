// Story v2 ("One payday in Abuja"). Illustrative figures in kobo for the public homepage only. They are
// never a customer's data and are never sent to or read from the API. Each available balance is computed
// from the moves before it, so the story cannot drift out of balance.

export type Moment = {
  label: string;
  title: string;
  text: string;
  /** Change to the available balance at this moment, in kobo. */
  changeKobo: number;
  /** Money reserved for review after this moment, in kobo (held, not spent). */
  heldKobo: number;
};

const OPENING = 10_000_000; // ₦100,000

export const moments: Moment[] = [
  {
    label: "Payday",
    title: "Payday arrives",
    text: "Your opening credit is ready. Share your ten-digit account number or your QR code to receive a transfer.",
    changeKobo: OPENING,
    heldKobo: 0,
  },
  {
    label: "Pay electricity",
    title: "The lights stay on",
    text: "₦10,000 goes to electricity. Check the meter details before you pay, then keep the receipt.",
    changeKobo: -1_000_000,
    heldKobo: 0,
  },
  {
    label: "Save",
    title: "A laptop takes shape",
    text: "₦25,000 moves to your laptop goal. It is still yours, kept apart from everyday spending.",
    changeKobo: -2_500_000,
    heldKobo: 0,
  },
  {
    label: "Send",
    title: "Shield pauses a transfer",
    text: "In this example, ₦20,000 to a new recipient is reserved for a review. The recipient has received ₦0 so far. A hold like this is one possible outcome, not a fixed rule.",
    changeKobo: -2_000_000,
    heldKobo: 2_000_000,
  },
  {
    label: "Cancel the hold",
    title: "Back in your balance",
    text: "You cancel the pending transfer and the ₦20,000 reservation is released. Your savings and the electricity payment stay exactly as they were.",
    changeKobo: 2_000_000,
    heldKobo: 0,
  },
];

/** Available balance after each moment: 100,000 → 90,000 → 65,000 → 45,000 → 65,000. */
export const availableAfter: number[] = moments.reduce<number[]>((all, m) => [...all, (all.at(-1) ?? 0) + m.changeKobo], []);

// Monthly Insights example: prewritten, clearly marked, no AI call. Weekly electricity in kobo.
export const insightMonths = {
  November: { weeks: [100_000, 250_000, 150_000, 300_000], summary: "₦8,000 on electricity across four weeks. Your largest payment was ₦3,000, in week four." },
  December: { weeks: [250_000, 150_000, 200_000, 400_000], summary: "₦10,000 on electricity across four weeks. That is ₦2,000 more than November." },
} as const;
export type InsightMonth = keyof typeof insightMonths;

// Current Verify policy (docs/KYC.md, verify.limit_policy version 1). Per payment / per Lagos day.
export const tiers = [
  { name: "Tier 1 · Basic", perPaymentKobo: 2_500_000, dailyKobo: 5_000_000, needs: "A fictional alias and practice NIN code, or a sample identity" },
  { name: "Tier 2 · Plus", perPaymentKobo: 10_000_000, dailyKobo: 20_000_000, needs: "A practice ID code and an on-device camera step or a sample portrait" },
  { name: "Tier 3 · Enhanced", perPaymentKobo: 50_000_000, dailyKobo: 100_000_000, needs: "A fictional Demo address and practice bill, checked by a reviewer" },
] as const;

/** Safe accessors (the compiler checks every index). Out-of-range indexes fall back to the first moment. */
export function momentAt(i: number): Moment {
  return moments[i] ?? (moments[0] as Moment);
}
export function availableAt(i: number): number {
  return availableAfter[i] ?? 0;
}
