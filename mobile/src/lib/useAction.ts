import * as Haptics from "expo-haptics";
import { useCallback, useRef, useState } from "react";
import { Platform } from "react-native";

import { useAuth } from "@/lib/auth/AuthProvider";
import { SessionEnded } from "@/lib/auth/native";
import { returnToStart } from "@/lib/auth/navigation";
import { readAction, type ActionOutcome } from "@/lib/pay";
import { newRequestKey } from "@/lib/pending";

/** A short buzz for success or failure (Android and iOS; nothing on web). */
export function buzz(kind: "success" | "error" | "tap"): void {
  if (Platform.OS === "web") return;
  const done =
    kind === "tap"
      ? Haptics.selectionAsync()
      : Haptics.notificationAsync(kind === "success" ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Error);
  done.catch(() => {});
}

/**
 * M8.5: one careful way to send any app write, as the web pages do. A keyed action (money or a trusted
 * recipient) gets one Idempotency-Key per subject, reused until a definite answer, so pressing again after
 * a lost reply repeats the same request and can never act twice. The PIN is passed in and never kept.
 */
export function useAction() {
  const { native, setSession } = useAuth();
  const keys = useRef(new Map<string, string>());
  const busyRef = useRef(false);
  const [busy, setBusy] = useState(false);

  const run = useCallback(
    async (path: `/${string}`, body: unknown, options: { subject?: string; fallback?: string } = {}): Promise<ActionOutcome> => {
      if (busyRef.current || !native) return { kind: "failed", text: "Please wait for the last request to finish." };
      busyRef.current = true;
      setBusy(true);
      let key: string | undefined;
      if (options.subject) {
        key = keys.current.get(options.subject) ?? newRequestKey();
        keys.current.set(options.subject, key);
      }
      try {
        const answer = await native.post(path, body, key ? { key } : {});
        const outcome = readAction(answer.status, answer.body, options.fallback);
        // Only a definite answer retires the key; "uncertain" and approval refusals keep it.
        if (options.subject && (outcome.kind === "ok" || outcome.kind === "failed")) keys.current.delete(options.subject);
        buzz(outcome.kind === "ok" ? "success" : outcome.kind === "uncertain" ? "tap" : "error");
        return outcome;
      } catch (error) {
        if (error instanceof SessionEnded) {
          setSession(null);
          returnToStart("/session-ended");
        }
        return { kind: "failed", text: "That could not be completed. Please try again." };
      } finally {
        busyRef.current = false;
        setBusy(false);
      }
    },
    [native, setSession],
  );

  return { run, busy };
}

/** Words for an uncertain answer, offered with the same button again. */
export const UNCERTAIN_TEXT = "We didn’t hear back. Press the same button again: it repeats the same request and cannot move money twice.";
