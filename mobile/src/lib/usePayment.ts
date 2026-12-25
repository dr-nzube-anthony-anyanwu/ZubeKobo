import { useCallback, useRef, useState } from "react";

import { useAuth } from "@/lib/auth/AuthProvider";
import { SessionEnded } from "@/lib/auth/native";
import { returnToStart } from "@/lib/auth/navigation";
import { readConfirm, type PendingPayment } from "@/lib/pay";
import { newRequestKey, securePendingStore } from "@/lib/pending";
import { buzz } from "@/lib/useAction";

// M8.4: one confirmation flow for transfers and bills, as on the web. The PIN goes out once with the
// request it approves and is never kept. Before anything is sent the review and its Idempotency-Key are
// saved in secure storage; only a definite answer from Java removes them. With no answer the screen says
// so and offers a retry that sends the same key, so a payment can never go through twice.

export type Review = { intentId: string; amountKobo: number; feeKobo: number; payee: string };

export type Step<R> =
  | { kind: "form" }
  /** Review on screen, waiting for the PIN. retry: repeating a confirmation whose answer was lost. */
  | { kind: "approve"; review: Review; retry: boolean }
  /** No trustworthy answer. The stored key stays until a retry gets one. */
  | { kind: "uncertain"; review: Review }
  | { kind: "done"; receipt: R; replay: boolean };

export function usePayment<R extends { state: string }>(kind: PendingPayment["kind"]) {
  const { native, session, setSession } = useAuth();
  const [step, setStep] = useState<Step<R>>({ kind: "form" });
  const [alert, setAlert] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  // Within one review the same key is reused, so a second tap or a retry repeats the same request.
  const keyFor = useRef<{ intentId: string; key: string } | null>(null);

  const ended = useCallback(() => {
    setSession(null);
    returnToStart("/session-ended");
  }, [setSession]);

  const review = useCallback((next: Review) => {
    keyFor.current = null;
    setAlert(null);
    setStep({ kind: "approve", review: next, retry: false });
  }, []);

  /** Resume a stored confirmation that never got an answer (after a restart or a lost connection). */
  const resume = useCallback((pending: PendingPayment) => {
    keyFor.current = { intentId: pending.intentId, key: pending.key };
    setAlert(null);
    setStep({
      kind: "approve",
      review: { intentId: pending.intentId, amountKobo: pending.amountKobo, feeKobo: 0, payee: pending.payee },
      retry: true,
    });
  }, []);

  const backToForm = useCallback(() => {
    keyFor.current = null;
    setAlert(null);
    setStep({ kind: "form" });
  }, []);

  const confirm = useCallback(
    async (current: Review, pin: string): Promise<void> => {
      if (busyRef.current || !native || session?.mode !== "native") return;
      busyRef.current = true;
      setBusy(true);
      setAlert(null);
      try {
        const stored = await securePendingStore.get();
        const lostBefore = stored !== null && stored.intentId === current.intentId;
        if (lostBefore) keyFor.current = { intentId: stored.intentId, key: stored.key };
        if (!keyFor.current || keyFor.current.intentId !== current.intentId) {
          keyFor.current = { intentId: current.intentId, key: newRequestKey() };
        }
        const key = keyFor.current.key;
        await securePendingStore.set({
          kind,
          username: session.username,
          intentId: current.intentId,
          key,
          amountKobo: current.amountKobo,
          payee: current.payee,
          savedAt: new Date().toISOString(),
        });
        const path = kind === "transfer" ? (`/transfer-intents/${current.intentId}/confirm` as const) : (`/bill-intents/${current.intentId}/confirm` as const);
        const answer = await native.post(path, { pin }, { key });
        const outcome = readConfirm<R>(answer.status, answer.body);
        switch (outcome.kind) {
          case "receipt":
            buzz(outcome.receipt.state === "POSTED" ? "success" : outcome.receipt.state === "DECLINED" || outcome.receipt.state === "FAILED" ? "error" : "tap");
            await securePendingStore.clear();
            keyFor.current = null;
            // Java answers 200 both for a replay and for a bill the provider refused, so "the answer to your
            // earlier request" is said only when this was a retry of an unanswered confirmation.
            setStep({ kind: "done", receipt: outcome.receipt, replay: outcome.replay && lostBefore });
            return;
          case "refused":
            buzz("error");
            // Nothing was sent by this request. An earlier lost one is still unknown, so keep its record.
            if (!lostBefore) await securePendingStore.clear();
            setAlert(outcome.text);
            return;
          case "expired":
            // An expired review was never used: Java answers a used one with its receipt instead.
            await securePendingStore.clear();
            keyFor.current = null;
            setStep({ kind: "form" });
            setAlert("That review expired, so nothing was sent. Please review it again.");
            return;
          case "uncertain":
            setStep({ kind: "uncertain", review: current });
            return;
          case "failed":
            await securePendingStore.clear();
            keyFor.current = null;
            setStep({ kind: "form" });
            setAlert(outcome.text);
            return;
        }
      } catch (error) {
        if (error instanceof SessionEnded) {
          ended();
          return;
        }
        // Storage failed before sending: nothing went out.
        setAlert("This phone could not prepare the payment safely, so nothing was sent. Please try again.");
      } finally {
        busyRef.current = false;
        setBusy(false);
      }
    },
    [native, session, kind, ended],
  );

  return { step, setStep, alert, setAlert, busy, review, resume, confirm, backToForm, ended };
}

/**
 * This customer's unanswered confirmation, transfer or bill, if any. Screens show it before offering a
 * new payment, so a second payment never replaces the reminder of one whose outcome is unknown.
 */
export async function pendingFor(username: string | undefined): Promise<PendingPayment | null> {
  const stored = await securePendingStore.get().catch(() => null);
  return stored && stored.username === username ? stored : null;
}

/** Forget a reminder after the customer has checked Activity themselves. */
export function forgetPending(): Promise<void> {
  return securePendingStore.clear();
}
