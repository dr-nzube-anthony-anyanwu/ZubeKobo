import * as Crypto from "expo-crypto";
import * as SecureStore from "expo-secure-store";

import { parsePending, uuidFrom, type PendingStore } from "@/lib/pay";

// M8.4: the one confirmation whose answer is not known yet, kept in the phone's secure storage until
// Java gives a definite answer. It holds the review and key so a retry repeats the same request and can
// never pay twice. It never holds the PIN, a token or a password.
const KEY = "zubekobo.pending";

export const securePendingStore: PendingStore = {
  get: async () => parsePending(await SecureStore.getItemAsync(KEY)),
  set: (pending) => SecureStore.setItemAsync(KEY, JSON.stringify(pending)),
  clear: () => SecureStore.deleteItemAsync(KEY),
};

/** A fresh Idempotency-Key from the phone's secure random source. */
export function newRequestKey(): string {
  return uuidFrom(Crypto.getRandomBytes(16));
}
