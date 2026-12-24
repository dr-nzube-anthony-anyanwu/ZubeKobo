import { useRef } from "react";
import { call, type Result } from "./api";

/**
 * Money movements that take an Idempotency-Key. The same details reuse the same key until Java gives
 * a definite answer, so pressing again after a lost reply can never move money twice. New details
 * get a new key.
 */
export function useKeyedCall() {
  const held = useRef<{ signature: string; key: string } | null>(null);
  // The proof (PIN or passkey) is sent with the request but never part of the remembered signature.
  return async function keyed<T>(path: string, csrf: string | null, body?: Record<string, unknown> | null, proof?: object): Promise<Result<T> | null> {
    const signature = path + "\n" + JSON.stringify(body ?? null);
    if (!held.current || held.current.signature !== signature) held.current = { signature, key: crypto.randomUUID() };
    let result: Result<T> | null;
    try {
      result = await call<T>(path, { method: "POST", csrf, key: held.current.key, body: proof || body ? { ...(body ?? {}), ...(proof ?? {}) } : undefined });
    } catch {
      result = null;
    }
    // A definite answer ends the request; an approval refusal (nothing ran) keeps it for the next proof.
    const code = (result?.data as { code?: string } | null)?.code;
    const refused = code === "INVALID_PIN" || code === "INVALID_PASSKEY" || code === "APPROVAL_REQUIRED" || code === "TEMPORARILY_LOCKED";
    if (result && result.status < 500 && !refused) held.current = null;
    return result;
  };
}
