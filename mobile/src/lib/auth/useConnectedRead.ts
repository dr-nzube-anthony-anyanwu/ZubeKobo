import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";

import { useAuth } from "@/lib/auth/AuthProvider";
import { SessionEnded, type NativeAuth } from "@/lib/auth/native";
import { returnToStart } from "@/lib/auth/navigation";

export type ConnectedRead<T> = { status: "loading" | "ready" | "error"; data: T | null; reload: () => void };

/**
 * Loads connected data each time the screen comes into view. If the server has ended the session
 * (expired, revoked, signed out elsewhere) the app goes to "You have been signed out".
 * Pass a loader defined outside the component, so it stays the same function between renders.
 */
export function useConnectedRead<T>(load: (client: NativeAuth) => Promise<T>): ConnectedRead<T> {
  const { native, session, setSession } = useAuth();
  const [state, setState] = useState<{ status: ConnectedRead<T>["status"]; data: T | null }>({ status: "loading", data: null });
  // One load; returns a cancel function so a screen that loses focus ignores a late answer.
  const run = useCallback(() => {
    if (!native || session?.mode !== "native") return undefined;
    let live = true;
    setState((s) => ({ status: s.data ? s.status : "loading", data: s.data }));
    load(native)
      .then((data) => live && setState({ status: "ready", data }))
      .catch((error: unknown) => {
        if (!live) return;
        if (error instanceof SessionEnded) {
          setSession(null);
          returnToStart("/session-ended");
          return;
        }
        setState((s) => ({ status: "error", data: s.data }));
      });
    return () => {
      live = false;
    };
  }, [native, session?.mode, setSession, load]);

  useFocusEffect(run);

  return { ...state, reload: () => void run() };
}
