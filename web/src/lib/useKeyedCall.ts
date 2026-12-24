import { useRef } from "react";
import { call, type Result } from "./api";

/**
 * Money movements that take an Idempotency-Key. The same details reuse the same key until Java gives
 * a definite answer, so pressing again after a lost reply can never move money twice. New details
 * get a new key.
 */
export function useKeyedCall() {
  const held = useRef<{ signature: string; key: string } | null>(null);
  return async function keyed<T>(path: string, csrf: string | null, body?: unknown): Promise<Result<T> | null> {
    const signature = path + "\n" + JSON.stringify(body ?? null);
    if (!held.current || held.current.signature !== signature) held.current = { signature, key: crypto.randomUUID() };
    let result: Result<T> | null;
    try {
      result = await call<T>(path, { method: "POST", csrf, key: held.current.key, body });
    } catch {
      result = null;
    }
    if (result && result.status < 500) held.current = null; // a definite answer: the next press is a new request
    return result;
  };
}
