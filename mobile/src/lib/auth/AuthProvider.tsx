import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { Platform } from "react-native";

import { API_BASE } from "@/lib/api/config";
import { createNativeAuth, deviceLabel, type NativeAuth } from "@/lib/auth/native";
import { createPracticeAuth, type PracticeOutcome } from "@/lib/auth/practice";
import { secureTokenStore } from "@/lib/auth/secureStore";
import { newRequestKey } from "@/lib/pending";
import type { AuthClient, AuthSession } from "@/lib/auth/types";

// Who is signed in. Practice mode (the default) keeps everything in memory. Connected mode starts only
// when Metro was started with EXPO_PUBLIC_ZUBEKOBO_API pointing at loopback; then the native client
// talks to the Java app routes and the refresh token survives a restart in secure storage.

type AuthValue = {
  client: AuthClient;
  /** The native client in connected mode, for reads; null in practice mode. */
  native: NativeAuth | null;
  session: AuthSession | null;
  /** True until a stored sign-in has been checked on launch (connected mode only). */
  restoring: boolean;
  setSession: (session: AuthSession | null) => void;
  /** Development only: which outcome the practice client gives next. */
  outcome: PracticeOutcome;
  setOutcome: (outcome: PracticeOutcome) => void;
};

const AuthContext = createContext<AuthValue | null>(null);

const practice = { outcome: "success" as PracticeOutcome };
const practiceClient = createPracticeAuth({ outcome: () => (__DEV__ ? practice.outcome : "success") });

function model(): string | undefined {
  const constants = Platform.constants as { Model?: string };
  return typeof constants.Model === "string" ? constants.Model : undefined;
}

const nativeClient: NativeAuth | null = API_BASE
  ? createNativeAuth({
      base: API_BASE,
      fetch: (url, init) => fetch(url, init),
      store: secureTokenStore,
      deviceName: deviceLabel(Platform.OS === "android" ? "Android" : Platform.OS === "ios" ? "iPhone" : "Web", model()),
      newId: newRequestKey,
    })
  : null;

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<AuthSession | null>(null);
  const [restoring, setRestoring] = useState(nativeClient !== null);
  const [outcome, setOutcomeState] = useState<PracticeOutcome>("success");
  const setOutcome = useCallback((next: PracticeOutcome) => {
    practice.outcome = next;
    setOutcomeState(next);
  }, []);

  useEffect(() => {
    if (!nativeClient) return;
    let live = true;
    nativeClient
      .restore()
      .then((resumed) => live && setSession(resumed))
      .finally(() => live && setRestoring(false));
    return () => {
      live = false;
    };
  }, []);

  const value = useMemo(
    () => ({ client: nativeClient ?? practiceClient, native: nativeClient, session, restoring, setSession, outcome, setOutcome }),
    [session, restoring, outcome, setOutcome],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used inside AuthProvider");
  return value;
}
