// Phase I: transaction approval in the browser. A proof is sent once with the request it approves and
// never stored: no localStorage, no URL, no logs. Java verifies every proof; this file only collects it.
import { call, type Result } from "./api";

export type Proof = { pin: string } | { passkey: { challengeId: string; credential: unknown } };

export type SecurityState = {
  pinSet: boolean;
  credentialVersion: number;
  frozen: boolean;
  frozenAt: string | null;
  lockedUntil: string | null;
  recoveryRequired: boolean;
  failures: number;
  reauthenticated: boolean;
  resetAllowed: boolean;
  recovery: string | null;
  pinAvailable: boolean;
  passkeysAvailable: boolean;
  passkeys: { id: string; label: string; createdAt: string; lastUsedAt: string }[];
  sessions: { id: string; label: string; signedInAt: string; activeUntil: string; current: boolean }[];
  events: { id: string; kind: string; alert: boolean; detail: string | null; at: string }[];
};

export type Operation = "TRANSFER" | "BILL" | "SAVINGS_DEPOSIT" | "SAVINGS_WITHDRAWAL" | "LOAN_ACCEPT" | "LOAN_REPAY" | "RECIPIENT_SAVE" | "UNFREEZE";

export const PIN_SHAPE = /^[0-9]{6}$/;

export async function securityState(): Promise<SecurityState | null> {
  const r = await call<SecurityState>("security").catch(() => null);
  return r?.status === 200 ? r.data : null;
}

/** Words for each refusal a protected request can get. Null when the result is not a refusal. */
export function refusal(result: Result<unknown> | null): { text: string; code: string; setUp?: boolean; locked?: boolean } | null {
  if (!result) return null;
  const data = (result.data ?? {}) as { code?: string; attemptsRemaining?: number; warning?: boolean; retryAt?: string; recoveryRequired?: boolean };
  switch (data.code) {
    case "INVALID_PIN":
    case "INVALID_PASSKEY": {
      const left = data.attemptsRemaining;
      const base = data.code === "INVALID_PIN" ? "That PIN isn’t right." : "The passkey couldn’t be confirmed.";
      if (left === undefined) return { code: data.code, text: base + " Nothing was sent." };
      return { code: data.code, text: `${base} ${data.warning ? `Careful: ${left} ${left === 1 ? "try" : "tries"} left before approvals lock for 15 minutes.` : `${left} tries left.`} Nothing was sent.` };
    }
    case "TEMPORARILY_LOCKED":
      return {
        code: data.code,
        locked: true,
        text: data.recoveryRequired
          ? "Approvals are locked after repeated wrong attempts. Ask for a PIN reset in Security."
          : `Approvals are locked after five wrong attempts. Try again after ${data.retryAt ? new Date(data.retryAt).toLocaleTimeString("en-NG", { hour: "2-digit", minute: "2-digit" }) : "15 minutes"}. Nothing was sent.`,
      };
    case "FROZEN":
      return { code: data.code, text: "Outgoing payments are frozen. Unfreeze them in Security to continue. Money can still come in." };
    case "PIN_SETUP_REQUIRED":
      return { code: data.code, setUp: true, text: "Create your transaction PIN first. It approves payments." };
    case "APPROVAL_REQUIRED":
      return { code: data.code, text: "Approve this with your PIN or passkey." };
    case "SECURITY_UNAVAILABLE":
      return { code: data.code, text: "Approvals are unavailable right now, so nothing can be sent. Please try again later." };
    case "REAUTH_REQUIRED":
      return { code: data.code, text: "Enter your password again to continue." };
    default:
      return null;
  }
}

// ---- passkeys ------------------------------------------------------------------------------------

const toBytes = (b64url: string) => Uint8Array.from(atob(b64url.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
const toB64 = (buffer: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(buffer))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

function credentialJson(c: PublicKeyCredential): unknown {
  const r = c.response as AuthenticatorAttestationResponse & AuthenticatorAssertionResponse;
  const response: Record<string, string> = { clientDataJSON: toB64(r.clientDataJSON) };
  if ("attestationObject" in r && r.attestationObject) response.attestationObject = toB64(r.attestationObject);
  if ("authenticatorData" in r && r.authenticatorData) response.authenticatorData = toB64(r.authenticatorData);
  if ("signature" in r && r.signature) response.signature = toB64(r.signature);
  if ("userHandle" in r && r.userHandle) response.userHandle = toB64(r.userHandle);
  return { id: c.id, rawId: toB64(c.rawId), type: c.type, response, clientExtensionResults: {} };
}

export function passkeysSupported(): boolean {
  return typeof window !== "undefined" && !!window.PublicKeyCredential && location.hostname === "localhost";
}

type CreationOptions = {
  challengeId: string;
  challenge: string;
  rp: { id: string; name: string };
  user: { id: string; name: string; displayName: string };
  pubKeyCredParams: { type: "public-key"; alg: number }[];
  authenticatorSelection: AuthenticatorSelectionCriteria;
  excludeCredentials: { type: "public-key"; id: string }[];
  timeout: number;
};

/** Registers a passkey: the server's challenge, the device's user verification, the server's check. */
export async function createPasskey(options: CreationOptions): Promise<{ challengeId: string; credential: unknown } | null> {
  const created = (await navigator.credentials
    .create({
      publicKey: {
        challenge: toBytes(options.challenge),
        rp: options.rp,
        user: { id: toBytes(options.user.id), name: options.user.name, displayName: options.user.displayName },
        pubKeyCredParams: options.pubKeyCredParams,
        authenticatorSelection: options.authenticatorSelection,
        excludeCredentials: options.excludeCredentials.map((c) => ({ type: c.type, id: toBytes(c.id) })),
        attestation: "none",
        timeout: options.timeout,
      },
    })
    .catch(() => null)) as PublicKeyCredential | null;
  return created ? { challengeId: options.challengeId, credential: credentialJson(created) } : null;
}

/**
 * Asks the device to sign this action's challenge. Cancelling returns null: nothing is submitted. The
 * server verifies the signature, origin, user verification and the one-time challenge.
 */
export async function passkeyProof(operation: Operation, subject: string, csrf: string | null): Promise<Proof | null> {
  const r = await call<{ challengeId: string; challenge: string; rpId: string; allowCredentials: { type: "public-key"; id: string }[]; timeout: number }>(
    "security/approval-options",
    { method: "POST", csrf, body: { operation, subject } },
  ).catch(() => null);
  if (!r || r.status !== 200 || !r.data) return null;
  const o = r.data;
  const assertion = (await navigator.credentials
    .get({
      publicKey: {
        challenge: toBytes(o.challenge),
        rpId: o.rpId,
        allowCredentials: o.allowCredentials.map((c) => ({ type: c.type, id: toBytes(c.id) })),
        userVerification: "required",
        timeout: o.timeout,
      },
    })
    .catch(() => null)) as PublicKeyCredential | null;
  return assertion ? { passkey: { challengeId: o.challengeId, credential: credentialJson(assertion) } } : null;
}

/** Plain words for security events, shared by the Security Centre and the inbox. */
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
