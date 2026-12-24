// "One payday in Abuja" for the phone. Fictional figures in integer kobo, taken from the web story
// (web/src/lib/story.ts): a ₦100,000 opening credit, ₦10,000 for electricity and ₦25,000 set aside for
// a laptop, leaving ₦65,000 available. Nothing here is read from or sent to ZubeKobo's API.
// The available balance is derived from the moves, so the story cannot drift out of balance.

export const OPENING_KOBO = 10_000_000; // ₦100,000
export const ELECTRICITY_KOBO = 1_000_000; // ₦10,000
export const SAVED_KOBO = 2_500_000; // ₦25,000
export const LAPTOP_TARGET_KOBO = 10_000_000; // ₦100,000
export const PREVIEW_HOLD_KOBO = 2_000_000; // ₦20,000

/** ₦65,000 = ₦100,000 − ₦10,000 − ₦25,000. */
export const AVAILABLE_KOBO = OPENING_KOBO - ELECTRICITY_KOBO - SAVED_KOBO;

export const sampleWallet = {
  name: "Ada",
  /** Fictional, ten digits, kept as text so the leading zero survives. */
  accountNumber: "0418275193",
  tier: "Tier 1 · Basic",
  tierNote: "Send up to ₦25,000 per payment and ₦50,000 a day.",
} as const;

export type ActivityItem = {
  id: string;
  title: string;
  detail: string;
  /** Signed change to the wallet, in kobo. Money moved to savings is still the customer's. */
  amountKobo: number;
  kind: "credit" | "bill" | "saving";
};

export const sampleActivity: readonly ActivityItem[] = [
  { id: "a3", title: "Laptop goal", detail: "Set aside · still yours", amountKobo: -SAVED_KOBO, kind: "saving" },
  { id: "a2", title: "Electricity", detail: "Abuja prepaid meter · complete", amountKobo: -ELECTRICITY_KOBO, kind: "bill" },
  { id: "a1", title: "Opening credit", detail: "Payday · sample funds", amountKobo: OPENING_KOBO, kind: "credit" },
];

export const electricityReceipt = {
  title: "Electricity payment",
  status: "Complete",
  amountKobo: ELECTRICITY_KOBO,
  provider: "Abuja prepaid electricity (fictional)",
  meter: "•••• 2047",
  token: "1234 5678 9012 3456 7890",
  reference: "ZK-BILL-SAMPLE-0001",
  date: "Friday 18 December 2026, 6:42 pm",
} as const;

export const previewTransfer = {
  recipient: "Chidi Okafor",
  recipientNote: "New recipient · •••• 7731",
  amountKobo: PREVIEW_HOLD_KOBO,
  reason: "Shield pauses a first payment of this size to a new recipient so you can check it.",
} as const;

export const laptopGoal = {
  name: "New laptop",
  savedKobo: SAVED_KOBO,
  targetKobo: LAPTOP_TARGET_KOBO,
} as const;

/** Prewritten for the preview. No AI service is called. */
export const allocationInsight = {
  heading: "You set aside 25% of payday",
  body:
    "Of your ₦100,000 payday, ₦25,000 went to your laptop goal. That is one naira in every four, kept apart from everyday spending. " +
    "Electricity took ₦10,000, or 10%, and ₦65,000, or 65%, is still available for the rest of the month.",
  note: "A prewritten example. In the connected app, insights come from your own records.",
  split: [
    { label: "Available", kobo: AVAILABLE_KOBO },
    { label: "Laptop goal", kobo: SAVED_KOBO },
    { label: "Electricity", kobo: ELECTRICITY_KOBO },
  ],
} as const;

export const shieldSteps = [
  { title: "You review the transfer", text: "The name, the last four digits and the amount are shown before anything is sent." },
  { title: "Shield checks it", text: "A first payment to a new recipient can be paused for a short review." },
  { title: "The money is reserved", text: "The amount is held, not sent. The recipient has received ₦0, and it cannot be spent twice." },
  { title: "You stay in control", text: "Cancel the hold and the full amount is available again. Nothing is lost." },
] as const;
