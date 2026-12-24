// Field checks that mirror the server's Registration and login schemas (contracts/openapi.yaml), and
// the same wording the web app uses (web/src/lib/api.ts). The server still decides; these only help.

import type { AuthError, PasswordReason } from "./types.ts";

export type RegistrationDraft = { displayName: string; username: string; password: string; simulationAccepted: boolean };
export type SignInDraft = { username: string; password: string };
export type FieldErrors<K extends string> = Partial<Record<K, string>>;

const USERNAME = /^[A-Za-z0-9_]{3,32}$/;
export const PASSWORD_MIN = 15;
export const PASSWORD_MAX = 128;

export function checkRegistration(d: RegistrationDraft): FieldErrors<keyof RegistrationDraft> {
  const errors: FieldErrors<keyof RegistrationDraft> = {};
  const name = d.displayName.trim();
  if (name.length < 1 || name.length > 60) errors.displayName = "Enter a display name of up to 60 characters.";
  if (!USERNAME.test(d.username.trim())) errors.username = "Use 3–32 letters, numbers or underscores.";
  if (d.password.length < PASSWORD_MIN) errors.password = passwordReasons.TOO_SHORT;
  else if (d.password.length > PASSWORD_MAX) errors.password = passwordReasons.TOO_LONG;
  if (!d.simulationAccepted) errors.simulationAccepted = "Tick the box to confirm you understand this is a simulation.";
  return errors;
}

export function checkSignIn(d: SignInDraft): FieldErrors<keyof SignInDraft> {
  const errors: FieldErrors<keyof SignInDraft> = {};
  const user = d.username.trim();
  if (user.length === 0) errors.username = "Enter your username.";
  else if (user.length > 128) errors.username = "That username is too long.";
  if (d.password.length === 0) errors.password = "Enter your password.";
  else if (d.password.length > 256) errors.password = "That password is too long.";
  return errors;
}

export const passwordReasons: Record<PasswordReason, string> = {
  TOO_SHORT: "Your password needs at least 15 characters.",
  TOO_LONG: "Your password is too long. Use 128 characters or fewer.",
  CONTAINS_NAME: "Your password must not contain your username, display name or ZubeKobo.",
  COMMON: "That password is too common. Try a few unrelated words together.",
  TOO_SIMPLE: "That password is too simple. Avoid repeated characters and sequences like 12345.",
};

export function minutes(seconds: number): string {
  const value = Math.max(1, Math.ceil(seconds / 60));
  return `${value} ${value === 1 ? "minute" : "minutes"}`;
}

/** Plain words for a failed sign-in or registration. */
export function explainAuthError(error: AuthError, during: "signIn" | "register"): string {
  switch (error.kind) {
    case "credentials":
      return during === "signIn"
        ? "That username and password did not match. Please try again."
        : "We could not sign you in with those details. If that username was already taken, go back and choose another.";
    case "password":
      return passwordReasons[error.reason];
    case "invalid":
      return "Please check your details. Usernames use 3–32 letters, numbers or underscores, and you must accept the simulation notice.";
    case "limited":
      return `Too many attempts. Please wait ${minutes(error.retryAfterSeconds)} and try again.`;
    case "unavailable":
      return "ZubeKobo is busy right now. Please try again in a moment.";
    case "offline":
      return "We could not reach ZubeKobo. Check your connection and try again.";
  }
}

export function hasErrors(errors: Record<string, string | undefined>): boolean {
  return Object.values(errors).some(Boolean);
}
