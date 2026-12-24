import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { AppShell } from "@/components/AppShell";
import { Button, LinkButton } from "@/components/Button";
import { Field } from "@/components/Field";
import { QrScanner } from "@/components/Qr";
import { Icon } from "@/components/Icon";
import { Approve } from "@/components/Approve";
import { HeldTransfer } from "@/components/HeldTransfer";
import { Receipt, declineText } from "@/components/Receipt";
import { Status } from "@/components/Status";
import {
  call,
  explain,
  type Limits,
  type Me,
  type Payments,
  type Problem,
  type Result,
  type Receipt as ReceiptData,
  type Recipient,
  type Recipients,
  type TransferReview,
  type Hold,
} from "@/lib/api";
import { formatAccountNumber, normalizeAccountNumber } from "@/lib/accountNumber";
import { refusal, type Proof } from "@/lib/approval";
import { formatDateTime, formatKobo, formatTime, toKobo } from "@/lib/money";
import { useKeyedCall } from "@/lib/useKeyedCall";
import { useSession } from "@/lib/useSession";
import { useStatus } from "@/lib/useStatus";

type Step = { kind: "form" } | { kind: "review"; review: TransferReview } | { kind: "uncertain"; review: TransferReview } | { kind: "result"; receipt: ReceiptData }
  // M4: Shield held the transfer for a person to check; nothing was posted.
  | { kind: "held"; paymentId: string };


export default function Send() {
  const status = useStatus();
  const [step, setStep] = useState<Step>({ kind: "form" });
  // The ten-digit account number of the recipient, as typed (normalized only when reviewed).
  const [reference, setReference] = useState("");
  const [scanning, setScanning] = useState(false);
  const [amount, setAmount] = useState("");
  const [limits, setLimits] = useState<Limits | null>(null);
  const [recipients, setRecipients] = useState<Recipient[]>([]);
  const [recent, setRecent] = useState<Payments["items"] | null>(null);
  const [busy, setBusy] = useState(false);
  // One key per confirmation. A lost reply is retried with the same key, so it cannot pay twice.
  const pending = useRef<{ intent: string; key: string } | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  const loadSide = useCallback(async (_me: Me, isCurrent: () => boolean) => {
    const [l, r, p] = await Promise.all([call<Limits>("limits"), call<Recipients>("beneficiaries"), call<Payments>("payments?limit=5")]);
    if (!isCurrent()) return;
    setLimits(l.status === 200 ? l.data : null);
    setRecipients(r.status === 200 && r.data ? r.data.items : []);
    setRecent(p.status === 200 && p.data ? p.data.items : null);
  }, []);
  const session = useSession(loadSide);

  // Each new step moves focus to its heading, so keyboard and screen-reader users follow along.
  useEffect(() => {
    if (step.kind === "result") document.getElementById("receipt-title")?.focus();
    else if (step.kind === "held") document.getElementById("held-title")?.focus();
    else if (step.kind !== "form") heading.current?.focus();
  }, [step]);

  const kobo = toKobo(amount);
  // A scanned code only fills the number. Nothing is paid until review and confirmation.
  const onScanned = useCallback((number: string) => {
    setScanning(false);
    setReference(number);
    status.say(`Scanned ${formatAccountNumber(number)}. Add the amount and review.`, "ok");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const closeScanner = useCallback(() => setScanning(false), []);
  const chosen = normalizeAccountNumber(reference);
  const nickname = recipients.find((r) => chosen && r.accountNumber === chosen)?.nickname;
  const unverified = limits?.tier === "UNVERIFIED";

  async function review(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const recipientAccountNumber = normalizeAccountNumber(reference);
    if (!recipientAccountNumber) {
      status.say("Enter the 10-digit ZubeKobo account number, for example 080 462 5193.");
      return;
    }
    if (!kobo) {
      status.say("Enter an amount in naira, with up to two decimal places.");
      return;
    }
    setBusy(true);
    try {
      let result;
      try {
        result = await call<TransferReview>("transfer-intents", {
          method: "POST",
          csrf: session.csrf.current,
          body: { recipientAccountNumber, amountKobo: kobo },
        });
      } catch {
        result = null;
      }
      if (result?.status === 401) return session.ended();
      if (!result || result.status !== 201 || !result.data) {
        const code = (result?.data as Partial<Problem> | null)?.code;
        if (result?.status === 404) status.say("We couldn’t confirm this ZubeKobo account. Check the number and try again.");
        else if (code === "SELF_TRANSFER") status.say("That is your own account number. Enter someone else’s.");
        else status.say(explain(result, "We could not prepare that transfer. Please try again."));
        return;
      }
      status.say("");
      pending.current = null;
      setStep({ kind: "review", review: result.data });
    } finally {
      setBusy(false);
    }
  }

  // Sends the confirmation with exactly one proof. Approval refusals (wrong PIN, locked, frozen) leave
  // the review in place with nothing sent, and keep the key so a retry can never pay twice.
  async function confirm(current: TransferReview, proof: Proof): Promise<Result<unknown> | null> {
    if (busy) return null;
    if (!pending.current || pending.current.intent !== current.intentId) {
      pending.current = { intent: current.intentId, key: crypto.randomUUID() };
    }
    const { intent, key } = pending.current;
    setBusy(true);
    try {
      let result;
      try {
        result = await call<ReceiptData | Problem>(`transfer-intents/${intent}/confirm`, { method: "POST", csrf: session.csrf.current, key, body: proof });
      } catch {
        result = null;
      }
      if (refusal(result)) return result;
      if (!result || result.status >= 500) {
        // No answer: keep the same key. Never assume success or failure.
        setStep({ kind: "uncertain", review: current });
        return null;
      }
      if (result.status === 401) {
        session.ended();
        return null;
      }
      pending.current = null;
      const data = result.data as (ReceiptData & Partial<Problem>) | null;
      if ((result.status === 202 || result.status === 200) && data?.state === "HELD") {
        setReference("");
        setAmount("");
        setStep({ kind: "held", paymentId: data.id });
      } else if ((result.status === 201 || result.status === 200 || result.status === 422) && data?.state) {
        if (data.state === "POSTED") {
          setReference("");
          setAmount("");
        }
        setStep({ kind: "result", receipt: data });
      } else if (data?.code === "INTENT_EXPIRED") {
        setStep({ kind: "form" });
        status.say("That review expired. Please review the transfer again. Your details are still filled in.");
      } else {
        setStep({ kind: "form" });
        status.say(explain(result, "That payment could not be completed."));
      }
      await session.refresh();
      return result;
    } finally {
      setBusy(false);
    }
  }

  function backToForm(message = "") {
    pending.current = null;
    setStep({ kind: "form" });
    status.say(message, "info");
    requestAnimationFrame(() => document.getElementById("send-amount")?.focus());
  }

  return (
    <AppShell session={session} current="send" title="Send money">
      <div className="animate-rise">
        <h1 className="m-0 text-[clamp(30px,4vw,42px)] font-extrabold">Send money</h1>
        <p className="m-0 mt-1 text-[15px] font-semibold text-ink" data-testid="send-hint">Check the name before you send.</p>
        <p className="m-0 mt-2 text-lg text-muted">
          {session.me ? (
            <>
              You have <span className="amount font-semibold text-ink">{formatKobo(session.me.wallet.availableKobo)}</span> in your wallet.
            </>
          ) : null}
        </p>
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-[1.35fr_1fr] [&>*]:min-w-0">
        <div className="grid gap-4">
          {step.kind === "form" ? (
            <section aria-labelledby="form-title" className="rounded-[var(--radius-panel)] border border-line bg-card p-6 sm:p-8">
              <h2 id="form-title" className="m-0 text-xl">
                Who are you paying?
              </h2>
              {unverified ? (
                <div className="mt-4 rounded-2xl bg-soft p-4" data-testid="unverified">
                  <p className="m-0 font-semibold">Finish setup to start sending money.</p>
                  <p className="m-0 mt-1 text-[15px] text-muted">It takes a minute with sample details. We don’t need a real ID.</p>
                  <LinkButton href="/verify" size="sm" className="mt-3">
                    <Icon name="shield" /> Finish setup
                  </LinkButton>
                </div>
              ) : null}
              <form method="post" onSubmit={review} noValidate className="mt-5 grid gap-5" data-testid="send-form">
                {recipients.length ? (
                  <div className="grid gap-1.5">
                    <label htmlFor="saved" className="text-[15px] font-semibold">
                      Saved recipient
                    </label>
                    <select
                      id="saved"
                      value={recipients.some((r) => r.accountNumber && r.accountNumber === chosen) ? (chosen ?? "") : ""}
                      onChange={(e) => e.target.value && setReference(e.target.value)}
                      className="min-h-12 w-full rounded-[var(--radius-control)] border border-line bg-card px-4 text-base text-ink"
                    >
                      <option value="">Choose a saved recipient…</option>
                      {recipients.map((r) =>
                        r.accountNumber ? (
                          <option key={r.id} value={r.accountNumber}>
                            {r.nickname} · {r.name} · {formatAccountNumber(r.accountNumber)}
                          </option>
                        ) : (
                          <option key={r.id} value="" disabled>
                            {r.nickname} · unavailable
                          </option>
                        ),
                      )}
                    </select>
                  </div>
                ) : null}
                <div>
                  <Field
                    id="send-reference"
                    label="ZubeKobo account number"
                    value={reference}
                    onChange={(e) => setReference(e.target.value)}
                    inputMode="numeric"
                    maxLength={16}
                    autoComplete="off"
                    spellCheck={false}
                    placeholder="080 462 5193"
                    className="amount font-mono text-lg tracking-[0.04em]"
                    hint="Ask them for their 10-digit account number, or scan their QR code. ZubeKobo accounts only."
                  />
                  {scanning ? (
                    <QrScanner onNumber={onScanned} onClose={closeScanner} />
                  ) : (
                    <Button size="sm" variant="ghost" className="mt-2" onClick={() => setScanning(true)} data-testid="scan">
                      <Icon name="search" /> Scan a QR code
                    </Button>
                  )}
                </div>
                <Field
                  id="send-amount"
                  label="Amount in naira"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  inputMode="decimal"
                  maxLength={14}
                  autoComplete="off"
                  placeholder="0.00"
                  className="amount text-lg"
                  hint={kobo ? <>You’re sending <strong className="amount text-ink">{formatKobo(kobo)}</strong>. Fee {formatKobo(0)}.</> : <>Transfer fee {formatKobo(0)}.</>}
                />
                <Status ref={status.ref} message={status.message} tone={status.tone} />
                <Button type="submit" disabled={busy || unverified} className="w-full sm:w-auto sm:justify-self-start">
                  {busy ? "Checking…" : "Review transfer"} <Icon name="arrowRight" />
                </Button>
              </form>
            </section>
          ) : null}

          {step.kind === "review" || step.kind === "uncertain" ? (
            <section aria-labelledby="review-title" className="rounded-[var(--radius-panel)] border border-line bg-card p-6 sm:p-8" data-testid="review">
              <h2 id="review-title" ref={heading} tabIndex={-1} className="m-0 text-2xl">
                {step.kind === "review" ? `Send ${formatKobo(step.review.amountKobo)} to ${step.review.recipientName}?` : "Checking your payment. Please don’t send again."}
              </h2>
              <p className="m-0 mt-2 text-muted">
                {step.kind === "review"
                  ? "Review the details before you confirm."
                  : "We didn’t hear back in time. Retry safely below: it repeats the same request with your PIN and will not pay twice. Or check your recent transfers first."}
              </p>
              <dl className="m-0 mt-5 grid rounded-2xl bg-soft px-5 py-2 text-[15px]">
                <ReviewRow label="Amount">
                  <span className="amount text-lg" data-testid="review-amount">
                    {formatKobo(step.review.amountKobo)}
                  </span>
                </ReviewRow>
                <ReviewRow label="To">
                  <span data-testid="review-name">{step.review.recipientName}</span>
                </ReviewRow>
                {nickname ? <ReviewRow label="Saved as">{nickname}</ReviewRow> : null}
                <ReviewRow label="Account">
                  <span className="font-mono text-[13px]" data-testid="review-account">{step.review.recipientReference}</span>
                </ReviewRow>
                <ReviewRow label="Fee">{formatKobo(step.review.feeKobo)}</ReviewRow>
                <ReviewRow label="Total">
                  <span className="amount">{formatKobo(step.review.amountKobo + step.review.feeKobo)}</span>
                </ReviewRow>
                <ReviewRow label="From">Your wallet</ReviewRow>
              </dl>
              <p className="m-0 mt-4 text-sm text-muted">
                Simulated transfer: no real money moves. This review expires at {formatTime(step.review.expiresAt)} Lagos time.
              </p>
              <div className="mt-6 flex flex-wrap gap-3">
                <div className="w-full">
                  <Approve
                    key={step.kind}
                    operation="TRANSFER"
                    subject={step.review.intentId}
                    csrf={session.csrf.current}
                    busy={busy}
                    confirmLabel={step.kind === "review" ? "Confirm with PIN" : "Retry safely with PIN"}
                    // After a lost reply, going back would drop the retry key: offer the recent transfers instead.
                    cancelLabel={step.kind === "review" ? "Edit details" : "Check recent transfers"}
                    onCancel={step.kind === "review" ? () => backToForm() : () => session.refresh()}
                    submit={(proof) => confirm(step.review, proof)}
                  />
                </div>
              </div>
            </section>
          ) : null}

          {step.kind === "held" ? <HeldStep paymentId={step.paymentId} csrf={session.csrf.current} onAnother={() => backToForm()} /> : null}

          {step.kind === "result" ? (
            <Receipt
              receipt={step.receipt}
              why={step.receipt.state === "DECLINED" ? declineText(step.receipt.reason, limits?.remainingKobo, limits?.perPaymentKobo) : undefined}
            >
              {step.receipt.state === "POSTED" ? (
                <>
                  <LinkButton href="/dashboard">Done</LinkButton>
                  <Button variant="outline" onClick={() => window.print()}>
                    <Icon name="receipt" /> Print receipt
                  </Button>
                  <Button variant="ghost" onClick={() => backToForm()}>
                    Send another
                  </Button>
                </>
              ) : (
                <>
                  <Button onClick={() => backToForm("Change the amount, then review again.")}>Change amount</Button>
                  <LinkButton href="/dashboard" variant="outline">
                    Back to home
                  </LinkButton>
                </>
              )}
            </Receipt>
          ) : null}
        </div>

        <aside className="no-print grid gap-4 [&>*]:min-w-0" aria-label="Your allowance and recent transfers">
          <section aria-labelledby="allowance-title" className="rounded-[var(--radius-panel)] border border-line bg-card p-6">
            <h2 id="allowance-title" className="m-0 text-xl">
              Today’s allowance
            </h2>
            {!limits ? (
              <p className="m-0 mt-4 h-6 w-2/3 animate-shimmer rounded-md bg-soft" aria-label="Loading" />
            ) : (
              <>
                <p className="m-0 mt-3 text-lg" data-testid="allowance">
                  {unverified ? "Sending opens after setup." : <>You have <strong className="amount">{formatKobo(limits.remainingKobo)}</strong> left to send today.</>}
                </p>
                <dl className="m-0 mt-4 grid grid-cols-2 gap-3 text-sm">
                  <div>
                    <dt className="text-muted">Per payment</dt>
                    <dd className="amount m-0 font-semibold">{formatKobo(limits.perPaymentKobo)}</dd>
                  </div>
                  <div>
                    <dt className="text-muted">Per day</dt>
                    <dd className="amount m-0 font-semibold">{formatKobo(limits.dailyKobo)}</dd>
                  </div>
                </dl>
                <p className="m-0 mt-3 text-sm text-muted">Resets at midnight, Lagos time.</p>
              </>
            )}
          </section>
          <SavedRecipients recipients={recipients} csrf={session.csrf.current} onChange={() => session.refresh()} onEnded={session.ended} onUse={(n) => {
            setReference(n);
            backToForm();
          }} />
          <section aria-labelledby="recent-title" className="rounded-[var(--radius-panel)] border border-line bg-card p-6">
            <h2 id="recent-title" className="m-0 text-xl">
              Recent transfers
            </h2>
            {!recent ? (
              <p className="m-0 mt-4 h-6 w-2/3 animate-shimmer rounded-md bg-soft" aria-label="Loading" />
            ) : recent.length === 0 ? (
              <p className="m-0 mt-3 text-muted">Your transfers will appear here, each with its receipt.</p>
            ) : (
              <ul className="m-0 mt-3 list-none p-0" data-testid="recent">
                {recent.map((p) => (
                  <li key={p.id} className="border-t border-line first:border-t-0">
                    <Link href={`/receipt?id=${p.id}`} className="flex items-center justify-between gap-3 py-3 hover:bg-soft/60">
                      <span className="min-w-0">
                        <span className="block truncate font-semibold">
                          {p.direction === "OUT" ? "To " : "From "}
                          {p.counterparty}
                        </span>
                        <span className="block text-sm text-muted">
                          {formatDateTime(p.at)}
                          {p.state === "DECLINED" ? <> · <span className="font-semibold text-warning">Declined</span></> : null}
                        </span>
                      </span>
                      <span className={`amount shrink-0 font-semibold ${p.direction === "IN" ? "text-positive" : ""}`}>
                        {p.direction === "IN" ? "+" : p.state === "POSTED" ? "\u2212" : ""}
                        {formatKobo(p.amountKobo)}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </aside>
      </div>
    </AppShell>
  );
}

function ReviewRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 border-b border-line py-3 last:border-b-0">
      <dt className="text-muted">{label}</dt>
      <dd className="m-0 min-w-0 text-right font-semibold">{children}</dd>
    </div>
  );
}

/** Saved recipients: add one by account number with a name you choose, use one, or remove one. */
function SavedRecipients({
  recipients,
  csrf,
  onChange,
  onEnded,
  onUse,
}: {
  recipients: Recipient[];
  csrf: string | null;
  onChange: () => void;
  onEnded: () => void;
  onUse: (number: string) => void;
}) {
  const status = useStatus();
  const keyed = useKeyedCall();
  const [busy, setBusy] = useState(false);

  const [pendingSave, setPendingSave] = useState<{ accountNumber: string; nickname: string } | null>(null);

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const d = new FormData(event.currentTarget);
    const accountNumber = normalizeAccountNumber(String(d.get("number") ?? ""));
    const nickname = String(d.get("nickname") ?? "").trim();
    if (!accountNumber || !nickname) {
      status.say("Enter a 10-digit account number and a name to remember them by.");
      return;
    }
    status.say("");
    setPendingSave({ accountNumber, nickname });
  }

  // Saving a trusted recipient is its own approved change. It never approves a payment.
  async function approveSave(details: { accountNumber: string; nickname: string }, proof: Proof): Promise<Result<unknown> | null> {
    setBusy(true);
    try {
      const result = await keyed<{ id: string }>("beneficiaries", csrf, details, proof);
      if (refusal(result)) return result;
      const code = (result?.data as Partial<Problem> | null)?.code;
      setPendingSave(null);
      if (result?.status === 401) {
        onEnded();
        return null;
      }
      if (result && (result.status === 201 || result.status === 200)) {
        status.say(result.status === 201 ? `Saved ${details.nickname}.` : "That person is already saved.", "ok");
        onChange();
      } else if (result?.status === 404) status.say("We couldn’t confirm this ZubeKobo account. Check the number and try again.");
      else if (code === "SELF_TRANSFER") status.say("That is your own account number.");
      else if (code === "RATE_LIMITED") status.say("You can keep up to 50 saved recipients, and look up 30 numbers every ten minutes.");
      else status.say(explain(result, "Check the number and the name (up to 30 characters), then try again."));
      return result;
    } finally {
      setBusy(false);
    }
  }

  async function remove(r: Recipient) {
    if (busy) return;
    setBusy(true);
    try {
      const result = await call(`beneficiaries/${r.id}/remove`, { method: "POST", csrf }).catch(() => null);
      if (result?.status === 401) return onEnded();
      if (result?.status === 204) status.say(`Removed ${r.nickname} from your saved recipients.`, "ok");
      else status.say("We couldn’t remove that right now. Please try again.");
      onChange();
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="saved-title" className="rounded-[var(--radius-panel)] border border-line bg-card p-6" data-testid="saved-recipients">
      <h2 id="saved-title" className="m-0 text-xl">
        Saved recipients
      </h2>
      <div className="mt-3">
        <Status ref={status.ref} message={status.message} tone={status.tone} />
      </div>
      {recipients.length ? (
        <ul className="m-0 mt-3 list-none p-0">
          {recipients.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-line py-3 first:border-t-0" data-testid="saved-item">
              <span className="min-w-0">
                <span className="block truncate font-semibold">{r.nickname}</span>
                <span className="block text-sm text-muted">
                  {r.name} · {r.accountNumber ? formatAccountNumber(r.accountNumber) : "unavailable"}
                </span>
              </span>
              <span className="flex gap-1">
                {r.accountNumber ? (
                  <Button size="sm" variant="outline" onClick={() => onUse(r.accountNumber as string)}>
                    Send
                  </Button>
                ) : null}
                <Button size="sm" variant="ghost" onClick={() => remove(r)} disabled={busy} aria-label={`Remove ${r.nickname}`}>
                  Remove
                </Button>
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="m-0 mt-2 text-muted">Save the people you pay often. Choosing one still needs review and confirmation.</p>
      )}
      {pendingSave ? (
        <div className="mt-4 rounded-2xl bg-soft p-4" data-testid="save-approve">
          <p className="m-0 font-semibold">
            Save {pendingSave.nickname} · {formatAccountNumber(pendingSave.accountNumber)}?
          </p>
          <p className="m-0 mt-1 text-sm text-muted">Approving saves this recipient only. Every payment still needs its own review and approval.</p>
          <Approve
            operation="RECIPIENT_SAVE"
            subject={"number:" + pendingSave.accountNumber}
            csrf={csrf}
            busy={busy}
            confirmLabel="Save with PIN"
            onCancel={() => setPendingSave(null)}
            submit={(proof) => approveSave(pendingSave, proof)}
          />
        </div>
      ) : null}
      <form method="post" onSubmit={save} noValidate className="mt-4 grid gap-3" data-testid="save-recipient">
        <Field label="Account number" name="number" inputMode="numeric" maxLength={16} autoComplete="off" placeholder="080 462 5193" className="amount font-mono" />
        <Field label="Name to remember them by" name="nickname" maxLength={30} autoComplete="off" placeholder="For example, Mum" />
        <Button type="submit" size="sm" variant="outline" disabled={busy} className="justify-self-start">
          Save recipient
        </Button>
      </form>
    </section>
  );
}

// M4: what the customer sees when Shield holds a transfer. The hold details come from /customer/holds.
function HeldStep({ paymentId, csrf, onAnother }: { paymentId: string; csrf: string | null; onAnother: () => void }) {
  const [hold, setHold] = useState<Hold | null>(null);
  const [failed, setFailed] = useState(false);
  const tries = useRef(0);
  const load = useCallback(async () => {
    const r = await call<{ items: Hold[] }>("holds").catch(() => null);
    const found = r?.status === 200 ? r.data?.items.find((h) => h.paymentId === paymentId) : undefined;
    if (found) setHold(found);
    else setFailed(true);
    // M4: the AI wording is written in the background; look again a few times while it is.
    if (found?.explanation?.updating && tries.current < 4) {
      tries.current += 1;
      setTimeout(() => void load(), 2500);
    }
  }, [paymentId]);
  useEffect(() => {
    void load();
  }, [load]);
  return (
    <section aria-labelledby="held-heading" className="rounded-[var(--radius-panel)] border border-line bg-card p-6 sm:p-8" data-testid="held-step">
      <h2 id="held-heading" className="m-0 text-xl">Your transfer is waiting for a quick check</h2>
      <p className="m-0 mt-2 text-muted">ZubeKobo Shield noticed something different about this transfer, so a person will check it before it is sent.</p>
      <div className="mt-5">
        {hold ? (
          <HeldTransfer hold={hold} csrf={csrf} onChanged={load} headingId="held-title" />
        ) : failed ? (
          <p className="m-0" id="held-title" tabIndex={-1}>Your transfer is held. You can see it, and cancel it, on <Link href="/security#held" className="font-semibold underline underline-offset-4">Security</Link>.</p>
        ) : (
          <p className="m-0 h-24 animate-shimmer rounded-2xl bg-soft" aria-label="Loading" id="held-title" tabIndex={-1} />
        )}
      </div>
      <div className="mt-5 flex flex-wrap gap-2">
        <LinkButton href="/dashboard">Back to home</LinkButton>
        <Button variant="outline" onClick={onAnother}>Send another</Button>
      </div>
    </section>
  );
}
