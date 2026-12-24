// Story v2: the fictional practice formats for typed Verify entry. The same rules run on the server
// (VerifyService); these copies give exact correction guidance before anything is sent. Values are kept
// only in component memory and are never written to the URL, storage or logs.

export type FieldRule = { pattern: RegExp; example: string; help: string };

export const rules = {
  alias: { pattern: /^Demo-[A-Za-z]{2,18}$/, example: "Demo-Amara", help: "Start with Demo- then 2 to 18 letters, for example Demo-Amara." },
  practiceCode: { pattern: /^ZK-NIN-[0-9]{4}$/, example: "ZK-NIN-4826", help: "Use ZK-NIN- then four digits, for example ZK-NIN-4826." },
  documentCode: { pattern: /^ZK-ID-[0-9]{4}$/, example: "ZK-ID-3159", help: "Use ZK-ID- then four digits, for example ZK-ID-3159." },
  unit: { pattern: /^[1-9][0-9]{0,2}$/, example: "14", help: "Use a unit number from 1 to 999, for example 14." },
  street: { pattern: /^[A-Za-z]{3,18}$/, example: "Crescent", help: "Use 3 to 18 letters after Demo, for example Crescent." },
  billCode: { pattern: /^ZK-BILL-[0-9]{4}$/, example: "ZK-BILL-8041", help: "Use ZK-BILL- then four digits, for example ZK-BILL-8041." },
} satisfies Record<string, FieldRule>;
export type TextField = keyof typeof rules;

/** A long run of digits looks like a real NIN, BVN or phone number: refuse it without keeping it. */
export function looksReal(value: string): boolean {
  return /^[0-9 ]{9,}$/.test(value.trim());
}

/** Null when the value matches, otherwise the exact correction to show. Surrounding spaces are explained. */
export function problem(field: TextField, value: string): string | null {
  if (value === "") return "Enter a value. " + rules[field].help;
  if (looksReal(value)) return "That looks like a real number. Never use a real NIN, BVN or phone number. " + rules[field].help;
  if (value !== value.trim()) return "Remove the spaces before or after it. " + rules[field].help;
  return rules[field].pattern.test(value) ? null : rules[field].help;
}

/** Masked for the review step: ZK-NIN-4826 becomes ZK-NIN-••26. */
export function mask(code: string): string {
  const m = /^(ZK-[A-Z]+-)[0-9]{2}([0-9]{2})$/.exec(code);
  return m ? `${m[1]}••${m[2]}` : "••••";
}

/** A practice code ending in 0000 deliberately simulates a failed check (server policy). */
export function simulatesFailure(code: string): boolean {
  return /-0000$/.test(code);
}

export const documentTypes = { PRACTICE_PASSPORT: "Practice passport", PRACTICE_LICENCE: "Practice driving licence" } as const;
export const proofTypes = { ELECTRICITY: "Electricity bill", WATER: "Water bill" } as const;
export const portraits = { PORTRAIT_A: "Sample portrait A · clear", PORTRAIT_B: "Sample portrait B · the retake case" } as const;
