// What each fictional practice meter does. They are seeded by payments V2 (scenario column) and never
// change, so every customer can try each outcome on purpose. Unknown meters get no note.
export const meterScenario: Record<string, string> = {
  "ZKM-1000-0001": "Practice meter: pays at once.",
  "ZKM-1000-0002": "Practice meter: pending first, then pays after a short wait.",
  "ZKM-1000-0003": "Practice meter: always fails, so you can see the money come back.",
  "ZKM-2000-0004": "Practice meter: pending first, then fails and the money comes back.",
};

const METER = /^ZKM-[0-9]{4}-[0-9]{4}$/;

/** A typed meter number in the practice format ("zkm 1000 0001" → "ZKM-1000-0001"), or null. */
export function normalizeMeter(input: string): string | null {
  const digits = input.toUpperCase().replace(/[\s-]/g, "");
  const m = /^ZKM([0-9]{4})([0-9]{4})$/.exec(digits);
  const value = m ? `ZKM-${m[1]}-${m[2]}` : null;
  return value && METER.test(value) ? value : null;
}
