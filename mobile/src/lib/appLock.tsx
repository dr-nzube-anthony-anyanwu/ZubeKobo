import * as LocalAuthentication from "expo-local-authentication";
import * as SecureStore from "expo-secure-store";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AppState, Platform, View } from "react-native";

import { useAuth } from "@/lib/auth/AuthProvider";
import type { AuthSession } from "@/lib/auth/types";

// M8.6: an optional app lock with the phone's fingerprint or face unlock (expo-local-authentication).
// It is a gate on this phone only: the server never sees a fingerprint and a successful prompt never
// approves a payment. Payments still need the transaction PIN, checked by Java.

const KEY = "zubekobo.applock";
/** Lock again after this long in the background or without a touch. */
export const AWAY_MS = 60_000;
export const IDLE_MS = 5 * 60_000;

type Support = { available: boolean; reason: string | null };

type LockValue = {
  enabled: boolean;
  locked: boolean;
  support: Support;
  /** Turn the lock on (after a successful prompt) or off. Returns false when the prompt failed. */
  setEnabled: (on: boolean) => Promise<boolean>;
  unlock: () => Promise<boolean>;
};

const LockContext = createContext<LockValue | null>(null);

async function supported(): Promise<Support> {
  if (Platform.OS === "web") return { available: false, reason: "App lock works on a phone only." };
  try {
    if (!(await LocalAuthentication.hasHardwareAsync())) return { available: false, reason: "This phone has no fingerprint or face unlock." };
    if (!(await LocalAuthentication.isEnrolledAsync())) return { available: false, reason: "Add a fingerprint in Android Settings first." };
    return { available: true, reason: null };
  } catch {
    return { available: false, reason: "App lock is not available on this phone." };
  }
}

async function prompt(message: string): Promise<boolean> {
  try {
    const result = await LocalAuthentication.authenticateAsync({ promptMessage: message, cancelLabel: "Cancel" });
    return result.success;
  } catch {
    return false;
  }
}

export function AppLockProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const connected = session?.mode === "native";
  const [enabled, setEnabledState] = useState(false);
  // The session that is locked. A new sign-in is a new session object, so it starts unlocked, and signing
  // out ends the lock without any extra step.
  const [lockedSession, setLockedSession] = useState<AuthSession | null>(null);
  const [support, setSupport] = useState<Support>({ available: false, reason: null });
  const current = useRef<AuthSession | null>(session);
  const lastActive = useRef(0);
  const backgroundAt = useRef<number | null>(null);
  // Only a sign-in resumed at launch is locked straight away; a fresh password sign-in is not.
  const launchSession = useRef<AuthSession | null>(session);
  useEffect(() => {
    current.current = session;
  }, [session]);
  const lock = useCallback(() => setLockedSession(current.current), []);

  // The stored choice and what the phone supports. A stored "on" locks a resumed session at launch.
  useEffect(() => {
    let live = true;
    void (async () => {
      const [s, stored] = await Promise.all([supported(), SecureStore.getItemAsync(KEY).catch(() => null)]);
      if (!live) return;
      setSupport(s);
      const on = stored === "on" && s.available;
      setEnabledState(on);
      lastActive.current = Date.now();
      if (on && launchSession.current?.mode === "native") setLockedSession(launchSession.current);
    })();
    return () => {
      live = false;
    };
  }, []);

  // Lock after a minute away, and after five minutes without a touch.
  useEffect(() => {
    if (!enabled || !connected) return;
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        if (backgroundAt.current !== null && Date.now() - backgroundAt.current >= AWAY_MS) lock();
        backgroundAt.current = null;
        lastActive.current = Date.now();
      } else if (backgroundAt.current === null) {
        backgroundAt.current = Date.now();
      }
    });
    const timer = setInterval(() => {
      if (lastActive.current > 0 && Date.now() - lastActive.current >= IDLE_MS) lock();
    }, 15_000);
    return () => {
      sub.remove();
      clearInterval(timer);
    };
  }, [enabled, connected, lock]);

  const unlock = useCallback(async () => {
    const ok = await prompt("Unlock ZubeKobo");
    if (ok) {
      lastActive.current = Date.now();
      setLockedSession(null);
    }
    return ok;
  }, []);

  const setEnabled = useCallback(
    async (on: boolean) => {
      if (on) {
        if (!support.available) return false;
        if (!(await prompt("Turn on app lock"))) return false;
        await SecureStore.setItemAsync(KEY, "on");
      } else {
        await SecureStore.deleteItemAsync(KEY);
        setLockedSession(null);
      }
      lastActive.current = Date.now();
      setEnabledState(on);
      return true;
    },
    [support.available],
  );

  const value = useMemo(
    () => ({ enabled, locked: enabled && connected && lockedSession !== null && lockedSession === session, support, setEnabled, unlock }),
    [enabled, lockedSession, session, connected, support, setEnabled, unlock],
  );
  return (
    <LockContext.Provider value={value}>
      {/* Any touch counts as activity. Capturing returns false, so touches still reach the app. */}
      <View
        style={{ flex: 1 }}
        onStartShouldSetResponderCapture={() => {
          lastActive.current = Date.now();
          return false;
        }}
      >
        {children}
      </View>
    </LockContext.Provider>
  );
}

export function useAppLock(): LockValue {
  const value = useContext(LockContext);
  if (!value) throw new Error("useAppLock must be used inside AppLockProvider");
  return value;
}
