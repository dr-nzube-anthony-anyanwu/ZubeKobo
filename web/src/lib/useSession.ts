import { useRouter } from "next/router";
import { useCallback, useEffect, useRef, useState } from "react";
import { call, type Inbox, type Me } from "./api";

export type Phase = "loading" | "ready" | "offline";

/**
 * The signed-in customer for one app screen, with the same rules as the current pages:
 * the CSRF proof from /me is held only in memory, only real interaction renews the login (at most
 * every five minutes), returning to the tab re-reads /me, and a newer load or a sign-out makes
 * older replies stale. onReady runs after each successful /me with an isCurrent() guard.
 */
export function useSession(onReady?: (me: Me, isCurrent: () => boolean) => unknown) {
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>("loading");
  const [me, setMe] = useState<Me | null>(null);
  const [unread, setUnread] = useState(0);
  const [bills, setBills] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const csrf = useRef<string | null>(null);
  const lastActivity = useRef(0);
  const generation = useRef(0);
  const ready = useRef(onReady);
  ready.current = onReady;

  const ended = useCallback(() => {
    generation.current++;
    csrf.current = null;
    router.replace("/login?notice=ended");
  }, [router]);

  const refresh = useCallback(async () => {
    const mine = ++generation.current;
    const isCurrent = () => mine === generation.current;
    try {
      const self = await call<Me>("me");
      if (!isCurrent()) return;
      if (self.status === 401) {
        // Signed in a moment ago on this page: say the session ended. Otherwise just ask to sign in.
        if (csrf.current) ended();
        else router.replace("/login");
        return;
      }
      if (self.status !== 200 || !self.data) {
        setPhase("offline");
        return;
      }
      csrf.current = self.data.csrfToken;
      setMe(self.data);
      setPhase("ready");
      const [inbox, billers] = await Promise.all([call<Inbox>("inbox"), call<unknown>("billers"), ready.current?.(self.data, isCurrent)]);
      if (!isCurrent()) return;
      if (inbox.status === 401) {
        ended();
        return;
      }
      setUnread(inbox.status === 200 && inbox.data ? inbox.data.unread + inbox.data.reminders.length : 0);
      setBills(billers.status === 200);
    } catch {
      if (isCurrent()) setPhase("offline");
    }
  }, [router, ended]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  useEffect(() => {
    async function activity(event: Event) {
      if (event.target instanceof Element && event.target.closest("[data-signout]")) return;
      if (!csrf.current || Date.now() - lastActivity.current < 300_000) return;
      lastActivity.current = Date.now();
      const mine = generation.current;
      try {
        const result = await call("activity", { method: "POST", csrf: csrf.current });
        if (mine === generation.current && (result.status === 401 || result.status === 403)) ended();
      } catch {
        /* offline: try again on the next interaction */
      }
    }
    function visible() {
      if (!document.hidden) refresh();
    }
    document.addEventListener("click", activity, { passive: true });
    document.addEventListener("keydown", activity, { passive: true });
    document.addEventListener("visibilitychange", visible);
    return () => {
      document.removeEventListener("click", activity);
      document.removeEventListener("keydown", activity);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [refresh, ended]);

  const signOut = useCallback(async () => {
    if (leaving) return;
    setLeaving(true);
    generation.current++;
    try {
      await call("logout", { method: "POST", csrf: csrf.current });
    } catch {
      /* signed out locally below */
    }
    csrf.current = null;
    router.replace("/login?notice=signedout");
  }, [leaving, router]);

  const retry = useCallback(() => {
    setPhase("loading");
    refresh();
  }, [refresh]);

  return { phase, me, unread, bills, csrf, refresh, retry, ended, signOut, leaving };
}

export type Session = ReturnType<typeof useSession>;
