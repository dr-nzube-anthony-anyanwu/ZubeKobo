// The sign-in boundary for the app. Screens talk only to an AuthClient. M8.2 ships the practice client
// (no network); M8.3 adds the native client for the Java app routes behind the same interface.

export type PasswordReason = "TOO_SHORT" | "TOO_LONG" | "CONTAINS_NAME" | "COMMON" | "TOO_SIMPLE";

/** Failures the real API can give (contracts/openapi.yaml, Error codes), plus "no reply". */
export type AuthError =
  | { kind: "credentials" } // 401 LOGIN_FAILED: the same for a wrong password and an unknown username
  | { kind: "password"; reason: PasswordReason } // 422 PASSWORD_REJECTED
  | { kind: "invalid" } // 400 or 422 INVALID_INPUT
  | { kind: "limited"; retryAfterSeconds: number } // 429 RATE_LIMITED
  | { kind: "unavailable" } // 503 UNAVAILABLE (sign-in switched off or busy)
  | { kind: "offline" }; // no reply at all

export type AuthSession = {
  mode: "practice" | "native";
  username: string;
  displayName: string;
};

export type Registration = { displayName: string; username: string; password: string; simulationAccepted: true };
export type Credentials = { username: string; password: string };

export type AuthResult = { ok: true; session: AuthSession } | { ok: false; error: AuthError };

export interface AuthClient {
  readonly mode: AuthSession["mode"];
  /** Whether this client can create accounts (practice: yes; native: yes since M8.5, given a random id source). */
  readonly canRegister: boolean;
  /** Creates the account and then signs in, as the web app does. */
  register(input: Registration): Promise<AuthResult>;
  signIn(input: Credentials): Promise<AuthResult>;
  signOut(session: AuthSession): Promise<void>;
}
