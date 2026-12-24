import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";

import { createPracticeAuth, type PracticeOutcome } from "@/lib/auth/practice";
import type { AuthClient, AuthSession } from "@/lib/auth/types";

// Holds who is signed in, in memory only (nothing is stored on the phone in M8.2). The client is the
// practice one; M8.3 swaps in the native client here and nowhere else.

type AuthValue = {
  client: AuthClient;
  session: AuthSession | null;
  setSession: (session: AuthSession | null) => void;
  /** Development only: which outcome the practice client gives next. */
  outcome: PracticeOutcome;
  setOutcome: (outcome: PracticeOutcome) => void;
};

const AuthContext = createContext<AuthValue | null>(null);

// One practice client for the app. Its development outcome lives beside it; release builds always succeed.
const practice = { outcome: "success" as PracticeOutcome };
const practiceClient = createPracticeAuth({ outcome: () => (__DEV__ ? practice.outcome : "success") });

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<AuthSession | null>(null);
  const [outcome, setOutcomeState] = useState<PracticeOutcome>("success");
  const setOutcome = useCallback((next: PracticeOutcome) => {
    practice.outcome = next;
    setOutcomeState(next);
  }, []);
  const value = useMemo(
    () => ({ client: practiceClient, session, setSession, outcome, setOutcome }),
    [session, outcome, setOutcome],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used inside AuthProvider");
  return value;
}
