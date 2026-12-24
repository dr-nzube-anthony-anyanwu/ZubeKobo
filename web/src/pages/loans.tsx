import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { AppShell } from "@/components/AppShell";
import { Approve } from "@/components/Approve";
import { Button, LinkButton } from "@/components/Button";
import { Field } from "@/components/Field";
import { Icon } from "@/components/Icon";
import { Status } from "@/components/Status";
import { call, explain, type Limits, type Loan, type LoanQuote, type Loans, type Me, type Problem, type Result } from "@/lib/api";
import { refusal, type Proof } from "@/lib/approval";
import { formatDate, formatDateTime, formatKobo, toKobo } from "@/lib/money";
import { useKeyedCall } from "@/lib/useKeyedCall";
import { useSession } from "@/lib/useSession";
import { useStatus } from "@/lib/useStatus";

const ineligible: Record<string, string> = {
  TIER_REQUIRED: "Loans need Tier 2 · Plus or higher.",
  LOAN_OUTSTANDING: "You already have a loan. Repay it before borrowing again.",
  AMOUNT_OUT_OF_RANGE: "Choose an amount between ₦5,000 and ₦100,000.",
  TERM_OUT_OF_RANGE: "Choose between 1 and 6 months.",
};
const moneyErrors: Record<string, string> = {
  INSUFFICIENT_FUNDS: "There is not enough available for that. Money on hold or in savings is not available to spend.",
  NOT_AVAILABLE: "That loan is already closed.",
  OVERPAYMENT: "That is more than you owe. Enter the outstanding amount or less.",
  LOAN_OUTSTANDING: "You already have a loan to repay first.",
  TIER_REQUIRED: "Loans need Tier 2 · Plus or higher.",
};
const stateWords: Record<string, string> = { PAID: "Paid", OVERDUE: "Overdue", DUE: "Due today", UPCOMING: "Upcoming" };

function moneyError(result: Result<unknown> | null, fallback: string): string {
  if (!result) return "We didn’t hear back. Press the same button again: it repeats the same request and cannot move money twice.";
  const problem = result.data as (Partial<Problem> & { reason?: string }) | null;
  return (problem?.reason && ineligible[problem.reason]) || (problem?.code && moneyErrors[problem.code]) || explain(result, fallback);
}

export default function LoansPage() {
  const status = useStatus();
  const [loans, setLoans] = useState<Loans | null>(null);
  const [limits, setLimits] = useState<Limits | null>(null);
  const [quote, setQuote] = useState<LoanQuote | null>(null);
  const [busy, setBusy] = useState(false);
  const [repay, setRepay] = useState("");
  const keyed = useKeyedCall();
  const quoteHeading = useRef<HTMLHeadingElement>(null);

  const load = useCallback(async (_me: Me, isCurrent: () => boolean) => {
    const [l, t] = await Promise.all([call<Loans>("loans"), call<Limits>("limits")]);
    if (!isCurrent()) return;
    if (l.status === 200) setLoans(l.data);
    if (t.status === 200) setLimits(t.data);
  }, []);
  const session = useSession(load);
  const csrf = session.csrf.current;
  const active = loans?.active ?? null;
  const eligibleTier = limits ? limits.tier === "TIER_2" || limits.tier === "TIER_3" : true;

  useEffect(() => {
    if (quote) quoteHeading.current?.focus();
  }, [quote]);

  async function getQuote(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const data = new FormData(event.currentTarget);
    const principalKobo = toKobo(String(data.get("amount") ?? ""));
    const months = Number(data.get("months"));
    if (!principalKobo) {
      status.say("Enter an amount in naira.");
      return;
    }
    setBusy(true);
    try {
      const result = await call<LoanQuote>("loan-quotes", { method: "POST", csrf, body: { principalKobo, months } }).catch(() => null);
      if (result?.status === 401) return session.ended();
      if (result?.status === 201 && result.data) {
        status.say("");
        setQuote(result.data);
      } else status.say(moneyError(result, "We could not prepare a repayment plan."));
    } finally {
      setBusy(false);
    }
  }

  async function accept(q: LoanQuote, proof: Proof): Promise<Result<unknown> | null> {
    if (busy) return null;
    setBusy(true);
    try {
      const result = await keyed<{ loanId: string }>(`loan-quotes/${q.id}/accept`, csrf, null, proof);
      if (refusal(result)) return result;
      if (result?.status === 401) {
        session.ended();
        return null;
      }
      if (result && (result.status === 201 || result.status === 200)) {
        setQuote(null);
        const first = q.installments[0];
        status.say(`${formatKobo(q.principalKobo)} is now in your wallet.${first ? ` Your first repayment is ${formatKobo(first.amountKobo)} on ${formatDate(first.dueDate)}.` : ""}`, "ok");
      } else status.say(moneyError(result, "We could not open that loan."));
      await session.refresh();
      return result;
    } finally {
      setBusy(false);
    }
  }

  const [repaying, setRepaying] = useState<{ loan: Loan; amountKobo: number } | null>(null);

  function pay(event: FormEvent<HTMLFormElement>, loan: Loan) {
    event.preventDefault();
    if (busy) return;
    const amountKobo = toKobo(repay);
    if (!amountKobo) {
      status.say("Enter an amount in naira.");
      return;
    }
    status.say("");
    setRepaying({ loan, amountKobo });
  }

  async function approveRepay(p: { loan: Loan; amountKobo: number }, proof: Proof): Promise<Result<unknown> | null> {
    const { loan, amountKobo } = p;
    setBusy(true);
    try {
      const result = await keyed<unknown>(`loans/${loan.id}/repayments`, csrf, { amountKobo }, proof);
      if (refusal(result)) return result;
      setRepaying(null);
      if (result?.status === 401) {
        session.ended();
        return null;
      }
      if (result && (result.status === 201 || result.status === 200)) {
        setRepay("");
        status.say(amountKobo === loan.outstandingKobo ? "Loan fully repaid. Well done!" : `Repaid ${formatKobo(amountKobo)}. Thank you.`, "ok");
      } else status.say(moneyError(result, "That repayment could not be completed."));
      await session.refresh();
      return result;
    } finally {
      setBusy(false);
    }
  }

  const nextInstallment = active?.installments.find((i) => i.state !== "PAID");
  const nextLeft = nextInstallment ? nextInstallment.amountKobo - nextInstallment.paidKobo : 0;

  return (
    <AppShell session={session} current="loans" title="Loans">
      <div className="animate-rise">
        <h1 className="m-0 text-[clamp(30px,4vw,42px)] font-extrabold">Loans</h1>
        <p className="m-0 mt-2 text-lg text-muted">Fee-free simulated loans. Check the full repayment schedule before you accept.</p>
      </div>
      <Status ref={status.ref} message={status.message} tone={status.tone} />

      {!loans ? (
        <p className="m-0 h-40 animate-shimmer rounded-[var(--radius-panel)] bg-soft" aria-label="Loading" />
      ) : active ? (
        <div className="grid items-start gap-6 lg:grid-cols-[1.35fr_1fr] [&>*]:min-w-0">
          <section aria-labelledby="loan-active-title" className="rounded-[var(--radius-panel)] border border-line bg-card p-6 sm:p-8" data-testid="loan-active">
            <h2 id="loan-active-title" className="m-0 text-xl">
              Your loan
            </h2>
            {active.nextDue?.amountKobo !== undefined && active.nextDue.dueDate ? (
              <p className="m-0 mt-3 text-lg" data-testid="loan-next">
                Your next repayment is <strong className="amount">{formatKobo(active.nextDue.amountKobo)}</strong> on {formatDate(active.nextDue.dueDate)}
                {active.nextDue.state === "OVERDUE" ? <strong className="text-warning"> · overdue</strong> : null}.
              </p>
            ) : null}
            <p className="m-0 mt-2 text-muted" data-testid="loan-outstanding">
              <span className="amount font-semibold text-ink">{formatKobo(active.outstandingKobo)}</span> outstanding of{" "}
              <span className="amount">{formatKobo(active.totalKobo)}</span> · borrowed {formatKobo(active.principalKobo)} on {formatDateTime(active.acceptedAt)}
            </p>
            <progress className="goal mt-3 block" max={active.totalKobo} value={active.paidKobo} aria-label="Repaid so far" />
            <h3 className="m-0 mt-6 text-lg">Schedule</h3>
            <ol className="m-0 mt-2 list-none p-0" data-testid="loan-schedule">
              {active.installments.map((i) => (
                <li key={i.number} className="flex items-center justify-between gap-3 border-t border-line py-3 text-[15px] first:border-t-0">
                  <span>
                    <span className="font-semibold">{formatDate(i.dueDate)}</span>
                    <span className={`ml-2 text-sm font-semibold ${i.state === "PAID" ? "text-positive" : i.state === "OVERDUE" ? "text-warning" : "text-muted"}`}>
                      {stateWords[i.state] ?? i.state}
                    </span>
                    {i.paidKobo > 0 && i.paidKobo < i.amountKobo ? <span className="ml-1 text-sm text-muted">({formatKobo(i.paidKobo)} paid)</span> : null}
                  </span>
                  <span className="amount font-semibold">{formatKobo(i.amountKobo)}</span>
                </li>
              ))}
            </ol>
          </section>
          <aside className="grid gap-4 [&>*]:min-w-0" aria-label="Repay">
            <section aria-labelledby="repay-title" className="rounded-[var(--radius-panel)] border border-line bg-card p-6">
              <h2 id="repay-title" className="m-0 text-xl">
                Repay
              </h2>
              <form method="post" onSubmit={(e) => pay(e, active)} noValidate className="mt-4 grid gap-4" data-testid="repay-form">
                <Field id="repay-amount" label="Amount in naira" value={repay} onChange={(e) => setRepay(e.target.value)} inputMode="decimal" maxLength={14} autoComplete="off" className="amount" />
                <div className="flex flex-wrap gap-2">
                  {nextLeft > 0 && nextLeft < active.outstandingKobo ? (
                    <Button size="sm" variant="outline" onClick={() => setRepay((nextLeft / 100).toFixed(2))}>
                      Next installment {formatKobo(nextLeft)}
                    </Button>
                  ) : null}
                  <Button size="sm" variant="outline" onClick={() => setRepay((active.outstandingKobo / 100).toFixed(2))}>
                    Everything {formatKobo(active.outstandingKobo)}
                  </Button>
                </div>
                <Button type="submit" disabled={busy} className="justify-self-start">
                  {busy ? "Paying…" : "Repay from wallet"}
                </Button>
              </form>
              {repaying ? (
                <div className="mt-4 rounded-2xl bg-soft p-4" data-testid="repay-approve">
                  <p className="m-0 font-semibold">Repay {formatKobo(repaying.amountKobo)} from your wallet?</p>
                  <p className="m-0 mt-1 text-sm text-muted">It pays the oldest installment first. No fee.</p>
                  <Approve
                    operation="LOAN_REPAY"
                    subject={`${repaying.loan.id}:${repaying.amountKobo}`}
                    csrf={csrf}
                    busy={busy}
                    confirmLabel="Repay with PIN"
                    onCancel={() => setRepaying(null)}
                    submit={(proof) => approveRepay(repaying, proof)}
                  />
                </div>
              ) : null}
              <p className="m-0 mt-4 text-sm text-muted">Repayments are never taken automatically. They pay the oldest installment first.</p>
            </section>
          </aside>
        </div>
      ) : quote ? (
        <section aria-labelledby="quote-title" className="max-w-[640px] rounded-[var(--radius-panel)] border border-line bg-card p-6 sm:p-8" data-testid="loan-quote">
          <h2 id="quote-title" ref={quoteHeading} tabIndex={-1} className="m-0 text-2xl">
            Borrow {formatKobo(quote.principalKobo)} over {quote.months} {quote.months === 1 ? "month" : "months"}?
          </h2>
          <p className="m-0 mt-2 text-muted">Check every repayment before you accept. Nothing is taken automatically.</p>
          <dl className="m-0 mt-5 grid rounded-2xl bg-soft px-5 py-2 text-[15px]">
            {[
              ["You receive", formatKobo(quote.principalKobo)],
              ["Fee", formatKobo(quote.feeKobo)],
              ["You repay in total", formatKobo(quote.totalKobo)],
            ].map(([k, v]) => (
              <div key={k} className="flex items-center justify-between gap-4 border-b border-line py-3 last:border-b-0">
                <dt className="text-muted">{k}</dt>
                <dd className="amount m-0 font-semibold">{v}</dd>
              </div>
            ))}
          </dl>
          <h3 className="m-0 mt-5 text-lg">Repayment schedule</h3>
          <p className="m-0 mt-1 text-[15px] text-muted">See every repayment before you decide. Due dates are Lagos dates.</p>
          <ol className="m-0 mt-2 list-none p-0" data-testid="quote-schedule">
            {quote.installments.map((i) => (
              <li key={i.number} className="flex justify-between gap-3 border-t border-line py-3 text-[15px] first:border-t-0">
                <span>
                  {i.number}. {formatDate(i.dueDate)}
                </span>
                <span className="amount font-semibold">{formatKobo(i.amountKobo)}</span>
              </li>
            ))}
          </ol>
          <p className="m-0 mt-4 text-sm text-muted">Simulated loan with fictional money: no credit check, no real lender. This offer expires at {formatDateTime(quote.expiresAt)}.</p>
          <Approve
            operation="LOAN_ACCEPT"
            subject={quote.id}
            csrf={csrf}
            busy={busy}
            confirmLabel={`Accept ${formatKobo(quote.principalKobo)} with PIN`}
            cancelLabel="Not now"
            onCancel={() => setQuote(null)}
            submit={(proof) => accept(quote, proof)}
          />
        </section>
      ) : (
        <section aria-labelledby="quote-form-title" className="max-w-[640px] rounded-[var(--radius-panel)] border border-line bg-card p-6 sm:p-8">
          <h2 id="quote-form-title" className="m-0 text-xl">
            See what a loan would cost
          </h2>
          {!eligibleTier ? (
            <div className="mt-4 rounded-2xl bg-soft p-4" data-testid="loan-tier">
              <p className="m-0 font-semibold">Loans need Tier 2 · Plus or higher.</p>
              <p className="m-0 mt-1 text-[15px] text-muted">Upgrade with a sample selfie or your camera, which stays on your device.</p>
              <LinkButton href="/verify" size="sm" className="mt-3">
                <Icon name="shield" /> Upgrade
              </LinkButton>
            </div>
          ) : null}
          <form method="post" onSubmit={getQuote} noValidate className="mt-5 grid gap-4" data-testid="quote-form">
            <Field label="Amount in naira" name="amount" inputMode="decimal" maxLength={14} autoComplete="off" placeholder="30,000" hint="Between ₦5,000 and ₦100,000. No fee." className="amount" />
            <div className="grid gap-1.5">
              <label htmlFor="loan-months" className="text-[15px] font-semibold">
                Months to repay
              </label>
              <select id="loan-months" name="months" defaultValue="3" className="min-h-12 w-full rounded-[var(--radius-control)] border border-line bg-card px-4 text-base text-ink">
                {[1, 2, 3, 4, 5, 6].map((m) => (
                  <option key={m} value={m}>
                    {m} {m === 1 ? "month" : "months"}
                  </option>
                ))}
              </select>
            </div>
            <Button type="submit" disabled={busy || !eligibleTier} className="justify-self-start">
              {busy ? "Preparing…" : "See my repayment plan"} <Icon name="arrowRight" />
            </Button>
          </form>
          {loans.past.length ? (
            <p className="m-0 mt-4 text-sm text-muted" data-testid="loans-past">
              {loans.past.length} past {loans.past.length === 1 ? "loan" : "loans"}, fully repaid.
            </p>
          ) : null}
        </section>
      )}
    </AppShell>
  );
}
