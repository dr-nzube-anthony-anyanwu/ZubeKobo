// The M8.2 practice client. It never touches the network or storage and never keeps a password: it
// checks the entry's shape, waits briefly so the busy state shows, and opens the sample wallet.
// In development a chosen outcome lets every error screen be tried on a phone.

import { checkRegistration, checkSignIn, hasErrors } from "./rules.ts";
import type { AuthClient, AuthError, AuthResult, AuthSession } from "./types.ts";

export type PracticeOutcome = "success" | AuthError["kind"];

export const practiceOutcomes: { outcome: PracticeOutcome; label: string }[] = [
  { outcome: "success", label: "Success" },
  { outcome: "credentials", label: "Wrong details" },
  { outcome: "password", label: "Password refused" },
  { outcome: "limited", label: "Too many attempts" },
  { outcome: "unavailable", label: "Switched off" },
  { outcome: "offline", label: "No connection" },
];

function failure(outcome: Exclude<PracticeOutcome, "success">): AuthError {
  switch (outcome) {
    case "password":
      return { kind: "password", reason: "COMMON" };
    case "limited":
      return { kind: "limited", retryAfterSeconds: 540 };
    default:
      return { kind: outcome };
  }
}

type Options = { delayMs?: number; outcome?: () => PracticeOutcome };

export function createPracticeAuth({ delayMs = 450, outcome = () => "success" }: Options = {}): AuthClient {
  // Display names chosen during this run, so a practice sign-in can greet by name. Never a password.
  const names = new Map<string, string>();
  const wait = () => new Promise<void>((done) => setTimeout(done, delayMs));
  const session = (username: string): AuthSession => {
    const key = username.trim().toLowerCase();
    return { mode: "practice", username: key, displayName: names.get(key) ?? username.trim() };
  };

  return {
    mode: "practice",
    canRegister: true,
    async register(input): Promise<AuthResult> {
      await wait();
      if (hasErrors(checkRegistration(input))) return { ok: false, error: { kind: "invalid" } };
      const chosen = outcome();
      if (chosen !== "success") return { ok: false, error: failure(chosen) };
      names.set(input.username.trim().toLowerCase(), input.displayName.trim());
      return { ok: true, session: session(input.username) };
    },
    async signIn(input): Promise<AuthResult> {
      await wait();
      if (hasErrors(checkSignIn(input))) return { ok: false, error: { kind: "invalid" } };
      const chosen = outcome();
      // A refused password is a registration outcome; at sign-in the server only says "did not match".
      if (chosen === "password") return { ok: false, error: { kind: "credentials" } };
      if (chosen !== "success") return { ok: false, error: failure(chosen) };
      return { ok: true, session: session(input.username) };
    },
    async signOut() {
      await wait();
    },
  };
}
