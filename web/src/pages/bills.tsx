import Link from "next/link";
import { useRouter } from "next/router";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { AppShell } from "@/components/AppShell";
import { Approve } from "@/components/Approve";
import { BillOutcome, billDeclineText } from "@/components/BillOutcome";
import { Button, LinkButton } from "@/components/Button";
import { Field } from "@/components/Field";
import { Icon } from "@/components/Icon";
import { Status } from "@/components/Status";
import { meterScenario, normalizeMeter } from "@/lib/meters";
import { call, explain, type Bill, type BillReview, type Limits, type Me, type Meters, type Problem, type Result } from "@/lib/api";
import { refusal, type Proof } from "@/lib/approval";
import { formatDateTime, formatKobo, formatTime, toKobo } from "@/lib/money";
import { useSession } from "@/lib/useSession";
import { useStatus } from "@/lib/useStatus";

type Step = { kind: "form" } | { kind: "review"; review: BillReview } | { kind: "uncertain"; review: BillReview } | { kind: "result"; bill: Bill };

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const words: Record<Bill["state"], string> = { POSTED: "Paid", PENDING: "Pending", FAILED: "Failed", DECLINED: "Declined" };

export default function Bills() {
  const router = useRouter();
  const status = useStatus();
  const [step, setStep] = useState<Step>({ kind: "form" });
  const [meters, setMeters] = useState<Meters["meters"] | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const [meter, setMeter] = useState("");
  // "TYPED": the customer types a meter number; Java looks it up and the review shows the holder.
  const [typed, setTyped] = useState("");
  const [amount, setAmount] = useState("");
  const [limits, setLimits] = useState<Limits | null>(null);
  const [history, setHistory] = useState<Bill[] | null>(null);
  const [busy, setBusy] = useState(false);
  // One key per confirmation. A lost reply is retried with the same key, so it cannot pay twice.
  const pending = useRef<{ intent: string; key: string } | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  const loadSide = useCallback(async (_me: Me, isCurrent: () => boolean) => {
    const [m, l, h] = await Promise.all([call<Meters>("billers"), call<Limits>("limits"), call<{ items: Bill[] }>("bills")]);
    if (!isCurrent()) return;
    if (m.status === 200 && m.data) {
      setMeters(m.data.meters);
      setMeter((current) => current || m.data?.meters[0]?.meterNumber || "");
    } else setUnavailable(true);
    if (l.status === 200) setLimits(l.data);
    if (h.status === 200 && h.data) setHistory(h.data.items);
  }, []);
  const session = useSession(loadSide);

  // A bill opened from Home or the statement: /bills?id=…
  useEffect(() => {
    if (!router.isReady || session.phase !== "ready") return;
    const id = typeof router.query.id === "string" ? router.query.id : "";
    if (!ID.test(id)) return;
    call<Bill>(`bills/${id.toLowerCase()}`).then((r) => {
      if (r.status === 200 && r.data) setStep({ kind: "result", bill: r.data });
      else status.say("We couldn’t find that bill. Bills open only for the person who paid them.");
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router.isReady, router.query.id, session.phase]);

  useEffect(() => {
    if (step.kind === "result") document.getElementById("bill-title")?.focus();
    else if (step.kind !== "form") heading.current?.focus();
  }, [step.kind]);

  // While the shown bill or any bill in the history is pending, check every three seconds for up to
  // three minutes. The money stays on hold meanwhile; Java settles or releases it exactly once.
  const shownPending = step.kind === "result" && step.bill.state === "PENDING" ? step.bill.id : null;
  const anyPending = !!history?.some((b) => b.state === "PENDING");
  useEffect(() => {
    if (!shownPending && !anyPending) return;
    const started = Date.now();
    const timer = setInterval(async () => {
      if (Date.now() - started > 180_000) return clearInterval(timer);
      const [one, all] = await Promise.all([
        shownPending ? call<Bill>(`bills/${shownPending}`).catch(() => null) : Promise.resolve(null),
        call<{ items: Bill[] }>("bills").catch(() => null),
      ]);
      if (one?.status === 200 && one.data && one.data.state !== "PENDING") setStep({ kind: "result", bill: one.data });
      if (all?.status === 200 && all.data) {
        setHistory(all.data.items);
        if (!all.data.items.some((b) => b.state === "PENDING")) {
          clearInterval(timer);
          await session.refresh();
        }
      }
    }, 3000);
    return () => clearInterval(timer);
  }, [shownPending, anyPending, session]);

  const kobo = toKobo(amount);
  const chosen = meters?.find((m) => m.meterNumber === meter);
  const meterNumber = meter === "TYPED" ? normalizeMeter(typed) : (chosen?.meterNumber ?? null);

  async function review(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    if (!meterNumber) {
      status.say(meter === "TYPED" ? "Enter a ZubeKobo practice meter number, for example ZKM-1000-0001." : "Choose a meter.");
      return;
    }
    if (!kobo) {
      status.say("Enter an amount in naira, with up to two decimal places.");
      return;
    }
    setBusy(true);
    try {
      const result = await call<BillReview>("bill-intents", { method: "POST", csrf: session.csrf.current, body: { meterNumber, amountKobo: kobo } }).catch(() => null);
      if (result?.status === 401) return session.ended();
      if (!result || result.status !== 201 || !result.data) {
        status.say(result?.status === 404 ? "We couldn’t find that meter. ZubeKobo uses fictional meters only, such as ZKM-1000-0001." : explain(result, "We could not prepare that bill payment. Please try again."));
        return;
      }
      status.say("");
      pending.current = null;
      setStep({ kind: "review", review: result.data });
    } finally {
      setBusy(false);
    }
  }

  async function confirm(current: BillReview, proof: Proof): Promise<Result<unknown> | null> {
    if (busy) return null;
    if (!pending.current || pending.current.intent !== current.intentId) pending.current = { intent: current.intentId, key: crypto.randomUUID() };
    const { intent, key } = pending.current;
    setBusy(true);
    try {
      const result = await call<Bill | Problem>(`bill-intents/${intent}/confirm`, { method: "POST", csrf: session.csrf.current, key, body: proof }).catch(() => null);
      if (refusal(result)) return result;
      if (!result || result.status >= 500) {
        // No answer: keep the same key. A pending bill keeps its money on hold and is never paid twice.
        setStep({ kind: "uncertain", review: current });
        return null;
      }
      if (result.status === 401) {
        session.ended();
        return null;
      }
      pending.current = null;
      const data = result.data as (Bill & Partial<Problem>) | null;
      if (data?.state) {
        if (data.state === "POSTED" || data.state === "PENDING") setAmount("");
        setStep({ kind: "result", bill: data });
      } else if (data?.code === "INTENT_EXPIRED") {
        setStep({ kind: "form" });
        status.say("That review expired. Please review the bill again. Your details are still filled in.");
      } else {
        setStep({ kind: "form" });
        status.say(explain(result, "That bill payment could not be completed."));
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
    if (router.query.id) router.replace("/bills", undefined, { shallow: true });
    status.say(message, "info");
    requestAnimationFrame(() => document.getElementById("bill-amount")?.focus());
  }

  return (
    <AppShell session={session} current="bills" title="Pay bills">
      <div className="animate-rise">
        <h1 className="m-0 text-[clamp(30px,4vw,42px)] font-extrabold">Pay bills</h1>
        <p className="m-0 mt-2 text-lg text-muted">Keep the lights on with a simulated electricity payment. Fictional meters only.</p>
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-[1.35fr_1fr] [&>*]:min-w-0">
        <div className="grid gap-4">
          {unavailable ? (
            <section className="rounded-[var(--radius-panel)] border border-line bg-card p-6" data-testid="bills-unavailable">
              <h2 className="m-0 text-xl">Bills aren’t available right now</h2>
              <p className="m-0 mt-2 text-muted">The simulated electricity provider is switched off on this server. Your wallet is unaffected.</p>
            </section>
          ) : null}

          {step.kind === "form" && !unavailable ? (
            <section aria-labelledby="bill-form-title" className="rounded-[var(--radius-panel)] border border-line bg-card p-6 sm:p-8">
              <h2 id="bill-form-title" className="m-0 text-xl">
                Electricity
              </h2>
              {limits?.tier === "UNVERIFIED" ? (
                <div className="mt-4 rounded-2xl bg-soft p-4" data-testid="unverified">
                  <p className="m-0 font-semibold">Finish setup to start paying bills.</p>
                  <LinkButton href="/verify" size="sm" className="mt-3">
                    <Icon name="shield" /> Finish setup
                  </LinkButton>
                </div>
              ) : null}
              <form method="post" onSubmit={review} noValidate className="mt-5 grid gap-5" data-testid="bill-form">
                <div className="grid gap-1.5">
                  <label htmlFor="bill-meter" className="text-[15px] font-semibold">
                    Meter
                  </label>
                  <select
                    id="bill-meter"
                    value={meter}
                    onChange={(e) => setMeter(e.target.value)}
                    className="min-h-12 w-full rounded-[var(--radius-control)] border border-line bg-card px-4 font-mono text-[15px] text-ink"
                  >
                    {(meters ?? []).map((m) => (
                      <option key={m.meterNumber} value={m.meterNumber}>
                        {m.meterNumber} · {m.holder} · {m.billerName}
                      </option>
                    ))}
                    <option value="TYPED">Type a meter number…</option>
                  </select>
                  {meter === "TYPED" ? (
                    <Field
                      id="bill-meter-typed"
                      label="Meter number"
                      value={typed}
                      onChange={(e) => setTyped(e.target.value)}
                      autoComplete="off"
                      spellCheck={false}
                      maxLength={20}
                      placeholder="ZKM-1000-0001"
                      className="font-mono"
                      hint="Fictional ZubeKobo meters only. We look it up and show the holder before you pay."
                    />
                  ) : chosen ? (
                    <>
                      <p className="m-0 text-sm text-muted">{chosen.address}</p>
                      {meterScenario[chosen.meterNumber] ? (
                        <p className="m-0 text-sm font-semibold text-ink" data-testid="meter-scenario">{meterScenario[chosen.meterNumber]}</p>
                      ) : null}
                    </>
                  ) : null}
                </div>
                <Field
                  id="bill-amount"
                  label="Amount in naira"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  inputMode="decimal"
                  maxLength={14}
                  autoComplete="off"
                  placeholder="0.00"
                  className="amount text-lg"
                  hint={kobo ? <>You’re paying <strong className="amount text-ink">{formatKobo(kobo)}</strong>. Fee {formatKobo(0)}.</> : <>Fee {formatKobo(0)}.</>}
                />
                <Status ref={status.ref} message={status.message} tone={status.tone} />
                <Button type="submit" disabled={busy || limits?.tier === "UNVERIFIED" || !meters} className="w-full sm:w-auto sm:justify-self-start">
                  {busy ? "Checking…" : "Review payment"} <Icon name="arrowRight" />
                </Button>
              </form>
            </section>
          ) : null}

          {step.kind === "review" || step.kind === "uncertain" ? (
            <section aria-labelledby="bill-review-title" className="rounded-[var(--radius-panel)] border border-line bg-card p-6 sm:p-8" data-testid="bill-review">
              <h2 id="bill-review-title" ref={heading} tabIndex={-1} className="m-0 text-2xl">
                {step.kind === "review" ? `Pay ${formatKobo(step.review.amountKobo)} to ${step.review.billerName}?` : "Checking your payment. Please don’t pay again."}
              </h2>
              <p className="m-0 mt-2 text-muted">
                {step.kind === "review"
                  ? "Check the meter and holder before you confirm."
                  : "We didn’t hear back in time. Retry safely: it uses the same request and will not pay twice. A pending payment keeps your money on hold."}
              </p>
              <dl className="m-0 mt-5 grid rounded-2xl bg-soft px-5 py-2 text-[15px]">
                {[
                  ["Amount", <span key="a" className="amount text-lg">{formatKobo(step.review.amountKobo)}</span>],
                  ["Biller", step.review.billerName],
                  ["Meter", <span key="m" className="font-mono text-[13px]">{step.review.meterNumber}</span>],
                  ["Holder", <span key="h" data-testid="bill-review-holder">{step.review.holder}</span>],
                  ["Address", step.review.address],
                  ["Fee", formatKobo(step.review.feeKobo)],
                  ["Total", <span key="t" className="amount">{formatKobo(step.review.amountKobo + step.review.feeKobo)}</span>],
                ].map(([label, value]) => (
                  <div key={label as string} className="flex items-center justify-between gap-4 border-b border-line py-3 last:border-b-0">
                    <dt className="text-muted">{label}</dt>
                    <dd className="m-0 min-w-0 text-right font-semibold">{value}</dd>
                  </div>
                ))}
              </dl>
              <p className="m-0 mt-4 text-sm text-muted">
                Simulated payment to a fictional biller: no real money moves and the token won’t work on a real meter. This review expires at{" "}
                {formatTime(step.review.expiresAt)} Lagos time.
              </p>
              <Approve
                key={step.kind}
                operation="BILL"
                subject={step.review.intentId}
                csrf={session.csrf.current}
                busy={busy}
                confirmLabel={step.kind === "review" ? "Pay with PIN" : "Retry safely with PIN"}
                // After a lost reply only Retry safely is offered, as before: going back would drop the key.
                cancelLabel="Edit details"
                onCancel={step.kind === "review" ? () => backToForm() : undefined}
                submit={(proof) => confirm(step.review, proof)}
              />
            </section>
          ) : null}

          {step.kind === "result" ? (
            <BillOutcome bill={step.bill} why={step.bill.state === "DECLINED" ? billDeclineText(step.bill.reason, limits?.remainingKobo, limits?.perPaymentKobo) : undefined}>
              {step.bill.state === "POSTED" ? (
                <>
                  <LinkButton href="/dashboard">Done</LinkButton>
                  <Button variant="outline" onClick={() => window.print()}>
                    <Icon name="receipt" /> Print receipt
                  </Button>
                </>
              ) : null}
              <Button variant={step.bill.state === "POSTED" ? "ghost" : "primary"} onClick={() => backToForm(step.bill.state === "DECLINED" ? "Change the amount, then review again." : "")}>
                {step.bill.state === "DECLINED" ? "Change amount" : "Pay another bill"}
              </Button>
            </BillOutcome>
          ) : null}
        </div>

        <aside className="no-print grid gap-4 [&>*]:min-w-0" aria-label="Your allowance and bill history">
          <section aria-labelledby="bill-allowance-title" className="rounded-[var(--radius-panel)] border border-line bg-card p-6">
            <h2 id="bill-allowance-title" className="m-0 text-xl">
              Today’s allowance
            </h2>
            {!limits ? (
              <p className="m-0 mt-4 h-6 w-2/3 animate-shimmer rounded-md bg-soft" aria-label="Loading" />
            ) : (
              <>
                <p className="m-0 mt-3 text-lg" data-testid="bill-allowance">
                  You can pay <strong className="amount">{formatKobo(limits.remainingKobo)}</strong> more today.
                </p>
                {limits.activeHoldsKobo > 0 ? (
                  <p className="m-0 mt-1 text-sm font-semibold text-warning" data-testid="bill-holds">
                    {formatKobo(limits.activeHoldsKobo)} on hold for pending bills
                  </p>
                ) : null}
                <p className="m-0 mt-3 text-sm text-muted">Bills count towards your daily limit, including money on hold. Per payment {formatKobo(limits.perPaymentKobo)}.</p>
              </>
            )}
          </section>
          <section aria-labelledby="bill-history-title" className="rounded-[var(--radius-panel)] border border-line bg-card p-6">
            <h2 id="bill-history-title" className="m-0 text-xl">
              Bill history
            </h2>
            {!history ? (
              <p className="m-0 mt-4 h-6 w-2/3 animate-shimmer rounded-md bg-soft" aria-label="Loading" />
            ) : history.length === 0 ? (
              <p className="m-0 mt-3 text-muted">Your bill payments will appear here, each with its outcome.</p>
            ) : (
              <ul className="m-0 mt-3 list-none p-0" data-testid="bill-history">
                {history.map((b) => (
                  <li key={b.id} className="border-t border-line first:border-t-0">
                    <Link href={`/bills?id=${b.id}`} shallow onClick={() => setStep({ kind: "result", bill: b })} className="flex items-center justify-between gap-3 py-3 hover:bg-soft/60">
                      <span className="min-w-0">
                        <span className="block truncate font-semibold">{b.billerName}</span>
                        <span className="block text-sm text-muted">
                          {formatDateTime(b.createdAt)} ·{" "}
                          <span className={`font-semibold ${b.state === "POSTED" ? "text-positive" : "text-warning"}`}>{words[b.state]}</span>
                        </span>
                      </span>
                      <span className="amount shrink-0 font-semibold">{formatKobo(b.amountKobo)}</span>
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
