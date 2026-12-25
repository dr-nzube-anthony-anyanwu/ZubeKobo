import * as SecureStore from "expo-secure-store";

import type { TokenStore } from "@/lib/auth/native";

// The refresh token, in the phone's keystore-backed secure storage. Nothing else is stored: the access
// token stays in memory and passwords are never kept.
const KEY = "zubekobo.refresh";

export const secureTokenStore: TokenStore = {
  get: () => SecureStore.getItemAsync(KEY),
  set: (value) => SecureStore.setItemAsync(KEY, value),
  clear: () => SecureStore.deleteItemAsync(KEY),
};
