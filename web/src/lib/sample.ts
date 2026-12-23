// The homepage example ("One payday in Abuja"). Illustrative figures in kobo, never a customer's
// data and never sent to or read from the API. Every derived number is computed here, so the story
// cannot drift out of balance.
export const payday = {
  openingKobo: 10_000_000, // ₦100,000
  electricityKobo: 500_000, // ₦5,000
  savedKobo: 2_000_000, // ₦20,000 moved to the laptop goal
  targetKobo: 10_000_000, // ₦100,000 laptop target
} as const;

export const derived = {
  availableKobo: payday.openingKobo - payday.electricityKobo - payday.savedKobo, // ₦75,000
  leftWalletKobo: payday.electricityKobo + payday.savedKobo, // ₦25,000
  goalPercent: Math.round((payday.savedKobo / payday.targetKobo) * 100), // 20
  toGoKobo: payday.targetKobo - payday.savedKobo, // ₦80,000
  stillYoursKobo: payday.openingKobo - payday.electricityKobo, // ₦95,000
};
