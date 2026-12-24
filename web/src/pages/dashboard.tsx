import Link from "next/link";
import { useCallback, useState } from "react";
import { AppShell, DestinationLink, visibleDestinations } from "@/components/AppShell";
import { Weave } from "@/components/Brand";
import { LinkButton, PlainLinkButton } from "@/components/Button";
import { Icon } from "@/components/Icon";
import { CopyFeedback, ReceiveDialog, useCopy } from "@/components/Receive";
import { Status } from "@/components/Status";
import { call, type Goals, type Hold, type Limits, type Loans, type Me, type Statement, type StatementLine } from "@/lib/api";
import { formatAccountNumber } from "@/lib/accountNumber";
import { formatDate, formatDateTime, formatDelta, formatKobo } from "@/lib/money";
import { useSession } from "@/lib/useSession";
import { useStatus } from "@/lib/useStatus";

const tierNames: Record<Limits["tier"], string> = {
  UNVERIFIED: "Unverified",
  TIER_1: "Tier 1 · Basic",
  TIER_2: "Tier 2 · Plus",
  TIER_3: "Tier 3 · Enhanced",
};

const statusWords: Partial<Record<StatementLine["status"], string>> = {
  DECLINED: "Declined",
  PENDING: "Checking",
  FAILED: "Failed",
};

type Data = {
  limits: Limits | null;
  goals: Goals["goals"] | null;
  loans: Loans | null;
  lines: StatementLine[] | null;
  reviewKobo: number;
};

export default function Dashboard() {
  const status = useStatus();
  const [data, setData] = useState<Data>({ limits: null, goals: null, loans: null, lines: null, reviewKobo: 0 });
  const [hidden, setHidden] = useState(false);

  // Everything on this screen is a Java reply, re-read whenever /me is (load, return to the tab).
  const loadCards = useCallback(async (_me: Me, isCurrent: () => boolean) => {
    const [limits, savings, loans, statement, holds] = await Promise.all([
      call<Limits>("limits"),
      call<Goals>("savings"),
      call<Loans>("loans"),
      call<Statement>("statement?limit=5"),
      call<{ items: Hold[] }>("holds").catch(() => null),
    ]);
    if (!isCurrent()) return;
    setData({
      limits: limits.status === 200 ? limits.data : null,
      goals: savings.status === 200 && savings.data ? savings.data.goals.filter((g) => g.status === "OPEN") : null,
      loans: loans.status === 200 ? loans.data : null,
      lines: statement.status === 200 && statement.data ? statement.data.items : null,
      reviewKobo: holds?.status === 200 && holds.data ? holds.data.items.filter((h) => h.state === "HELD").reduce((a, h) => a + h.amountKobo, 0) : 0,
    });
  }, []);
  const session = useSession(loadCards);
  const me = session.me;

  const copier = useCopy();
  const [receiving, setReceiving] = useState(false);

  // Three distinct figures, each counted once: available already excludes every hold; held for review
  // comes from Shield's pending holds; the rest of the held money belongs to pending bills.
  const held = me ? me.wallet.postedKobo - me.wallet.availableKobo : 0;
  const review = Math.min(data.reviewKobo, held);
  const billHolds = held - review;
  const setAside = data.goals ? data.goals.reduce((a, g) => a + g.balanceKobo, 0) : 0;

  return (
    <AppShell session={session} current="home" title="Home">
      {me ? (
            <>
              <div className="animate-rise">
                <h1 className="m-0 text-[clamp(30px,4vw,42px)] font-extrabold" data-testid="greeting">
                  Hi, {me.displayName}.
                </h1>
                <p className="m-0 mt-2 text-lg text-muted" data-testid="summary">
                  {hidden ? "Your balance is hidden." : <>You have <span className="amount font-semibold text-ink">{formatKobo(me.wallet.availableKobo)}</span> available.</>}
                </p>
              </div>
              <Status ref={status.ref} message={status.message} tone={status.tone} />

              <div className="grid gap-6 lg:grid-cols-[1.25fr_1fr]">
                <section aria-labelledby="wallet-title" className="relative isolate overflow-hidden rounded-[var(--radius-panel)] bg-[linear-gradient(125deg,var(--wallet-from),var(--wallet-to))] p-6 text-white sm:p-8">
                  <Weave className="pointer-events-none absolute -bottom-[30%] -right-[20%] -z-10 w-[80%] opacity-35" />
                  <div className="flex items-start justify-between gap-3">
                    <h2 id="wallet-title" className="m-0 font-body text-[15px] font-medium tracking-normal text-mist">
                      Available now
                    </h2>
                    <button
                      type="button"
                      onClick={() => setHidden((v) => !v)}
                      aria-pressed={hidden}
                      className="inline-flex min-h-11 shrink-0 items-center gap-2 whitespace-nowrap rounded-full bg-white/10 px-4 text-sm font-semibold hover:bg-white/20"
                    >
                      <Icon name={hidden ? "eye" : "eyeOff"} /> {hidden ? "Show balance" : "Hide balance"}
                    </button>
                  </div>
                  <p className="amount m-0 mt-2 font-body text-[clamp(34px,5vw,48px)] font-bold tracking-[-0.035em]" data-testid="balance">
                    {hidden ? "₦ • • • • • •" : formatKobo(me.wallet.availableKobo)}
                  </p>
                  {!hidden && (setAside > 0 || held > 0) ? (
                    <dl className="m-0 mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm text-mist" data-testid="balance-parts">
                      {setAside > 0 ? (
                        <div className="flex gap-1.5"><dt>Set aside</dt><dd className="amount m-0 font-semibold text-white" data-testid="set-aside">{formatKobo(setAside)}</dd></div>
                      ) : null}
                      {review > 0 ? (
                        <div className="flex gap-1.5"><dt>Held for review</dt><dd className="amount m-0 font-semibold text-white" data-testid="held-review">{formatKobo(review)}</dd></div>
                      ) : null}
                      {billHolds > 0 ? (
                        <div className="flex gap-1.5" data-testid="held"><dt>On hold for pending bills</dt><dd className="amount m-0 font-semibold text-white">{formatKobo(billHolds)}</dd></div>
                      ) : null}
                    </dl>
                  ) : null}
                  <div className="mt-6 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                    <span className="text-mist">Account number</span>
                    <span className="amount font-mono text-[17px] font-semibold tracking-[0.04em] text-white" data-testid="account-number">
                      {formatAccountNumber(me.wallet.accountNumber)}
                    </span>
                    <button
                      type="button"
                      onClick={() => copier.copy(me.wallet.accountNumber)}
                      className="inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 font-semibold text-lime hover:bg-white/10"
                      aria-label="Copy account number"
                      data-testid="copy-number"
                    >
                      <Icon name="copy" className="size-4" /> Copy
                    </button>
                  </div>
                  <div className="text-mist [&_[data-testid=copy-fallback]]:text-white">
                    <CopyFeedback state={copier.state} what="Account number" />
                  </div>
                  <p className="m-0 mt-1 text-sm text-mist">ZubeKobo · Personal</p>
                  <div className="mt-5 flex flex-wrap gap-3">
                    <Link href="/send" className="inline-flex min-h-11 items-center gap-2 rounded-full bg-accent px-5 font-semibold text-on-accent hover:brightness-105">
                      <Icon name="send" /> Send money
                    </Link>
                    <button
                      type="button"
                      onClick={() => setReceiving(true)}
                      className="inline-flex min-h-11 items-center gap-2 rounded-full bg-white/10 px-5 font-semibold text-white hover:bg-white/20"
                      data-testid="receive-open"
                    >
                      <Icon name="arrowDown" /> Receive money
                    </button>
                  </div>
                </section>
                <ReceiveDialog open={receiving} onClose={() => setReceiving(false)} name={me.displayName} number={me.wallet.accountNumber} />

                <section aria-labelledby="actions-title" className="rounded-[var(--radius-panel)] border border-line bg-card p-6">
                  <h2 id="actions-title" className="m-0 text-xl">
                    What would you like to do?
                  </h2>
                  <ul className="m-0 mt-4 grid list-none grid-cols-2 gap-3 p-0">
                    {visibleDestinations(session.bills)
                      .filter((d) => d.key !== "home" && d.key !== "statement")
                      .map((d) => (
                        <li key={d.key}>
                          <DestinationLink d={d} className="flex min-h-[88px] flex-col justify-between gap-2 rounded-2xl bg-soft p-4 font-semibold text-ink transition hover:-translate-y-0.5 hover:shadow-[0_8px_22px_#001e1b1f]">
                            <span className="grid size-10 place-items-center rounded-xl bg-card text-emerald">
                              <Icon name={d.icon} />
                            </span>
                            {d.label}
                          </DestinationLink>
                        </li>
                      ))}
                  </ul>
                </section>
              </div>

              <div className="grid gap-6 md:grid-cols-2">
                <LimitsCard limits={data.limits} />
                <LoanCard loans={data.loans} />
              </div>

              <div className="grid gap-6 lg:grid-cols-[1fr_1.25fr]">
                <GoalsCard goals={data.goals} />
                <ActivityCard lines={data.lines} hidden={hidden} />
              </div>
            </>
      ) : null}
    </AppShell>
  );
}

function Card({ id, title, children, action }: { id: string; title: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <section aria-labelledby={id} className="flex flex-col rounded-[var(--radius-panel)] border border-line bg-card p-6">
      <div className="flex items-center justify-between gap-3">
        <h2 id={id} className="m-0 text-xl">
          {title}
        </h2>
        {action}
      </div>
      <div className="mt-4 flex flex-1 flex-col">{children}</div>
    </section>
  );
}

function Pending() {
  return <p className="m-0 h-6 w-2/3 animate-shimmer rounded-md bg-soft" aria-label="Loading" />;
}

function LimitsCard({ limits }: { limits: Limits | null }) {
  return (
    <Card id="limits-title" title="Today’s allowance" action={limits ? <span className="rounded-full bg-soft px-3 py-1 text-sm font-semibold">{tierNames[limits.tier]}</span> : null}>
      {!limits ? (
        <Pending />
      ) : limits.tier === "UNVERIFIED" ? (
        <>
          <p className="m-0 text-ink">Your account number is ready. Finish Tier 1 to send. It takes a minute with fictional practice details or a sample.</p>
          <LinkButton href="/verify" size="sm" className="mt-4 self-start">
            <Icon name="shield" /> Finish setup
          </LinkButton>
        </>
      ) : (
        <>
          <p className="m-0 text-lg" data-testid="remaining">
            You have <strong className="amount">{formatKobo(limits.remainingKobo)}</strong> left to send today.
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
          <Link href="/verify" className="mt-4 self-start font-semibold underline underline-offset-4">
            View limits
          </Link>
        </>
      )}
    </Card>
  );
}

function LoanCard({ loans }: { loans: Loans | null }) {
  const active = loans?.active ?? null;
  return (
    <Card id="loan-title" title="Loans">
      {!loans ? (
        <Pending />
      ) : active ? (
        <>
          {active.nextDue && active.nextDue.amountKobo !== undefined && active.nextDue.dueDate ? (
            <p className="m-0 text-lg" data-testid="next-due">
              Your next repayment is <strong className="amount">{formatKobo(active.nextDue.amountKobo)}</strong> on{" "}
              {formatDate(active.nextDue.dueDate)}.
            </p>
          ) : null}
          <p className="m-0 mt-2 text-sm text-muted">
            <span className="amount">{formatKobo(active.outstandingKobo)}</span> outstanding of{" "}
            <span className="amount">{formatKobo(active.totalKobo)}</span>
          </p>
          <Link href="/loans" className="mt-4 self-start font-semibold underline underline-offset-4">
            View schedule
          </Link>
        </>
      ) : (
        <>
          <p className="m-0 text-ink">No active loan. Check the full schedule of a simulated loan before you decide.</p>
          <LinkButton href="/loans" variant="outline" size="sm" className="mt-4 self-start">
            See a quote
          </LinkButton>
        </>
      )}
    </Card>
  );
}

function GoalsCard({ goals }: { goals: Goals["goals"] | null }) {
  return (
    <Card id="goals-title" title="Savings goals" action={goals && goals.length ? <Link href="/savings" className="text-sm font-semibold underline underline-offset-4">Manage</Link> : null}>
      {!goals ? (
        <Pending />
      ) : goals.length === 0 ? (
        <>
          <p className="m-0 text-ink">Give your savings a name. Set a target and track each contribution.</p>
          <LinkButton href="/savings" size="sm" className="mt-4 self-start">
            <Icon name="save" /> Start a goal
          </LinkButton>
        </>
      ) : (
        <ul className="m-0 grid list-none gap-4 p-0">
          {goals.slice(0, 3).map((g) => (
            <li key={g.id}>
              <div className="flex items-baseline justify-between gap-3">
                <strong className="min-w-0 truncate">{g.name}</strong>
                <span className="text-sm font-semibold">{g.progressPercent}%</span>
              </div>
              <p className="m-0 text-sm text-muted">
                <span className="amount">{formatKobo(g.balanceKobo)}</span> saved ·{" "}
                <span className="amount">{formatKobo(Math.max(0, g.targetKobo - g.balanceKobo))}</span> to go
              </p>
              <progress className="goal mt-2 block" max={g.targetKobo} value={Math.min(g.balanceKobo, g.targetKobo)} aria-label={`${g.name} progress`} />
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function ActivityCard({ lines, hidden }: { lines: StatementLine[] | null; hidden: boolean }) {
  return (
    <Card id="activity-title" title="Recent activity" action={<span className="flex flex-wrap gap-3"><Link href="/insights" className="text-sm font-semibold underline underline-offset-4" data-testid="insights-link">Insights</Link><Link href="/statement" className="text-sm font-semibold underline underline-offset-4">Full statement</Link></span>}>
      {!lines ? (
        <Pending />
      ) : lines.length === 0 ? (
        <p className="m-0 text-muted">No activity yet. Your first payment will appear here.</p>
      ) : (
        <ul className="m-0 list-none p-0" data-testid="activity">
          {lines.map((l) => (
            <li key={l.id} className="flex items-center justify-between gap-3 border-t border-line py-3 first:border-t-0 first:pt-0">
              <div className="min-w-0">
                <p className="m-0 truncate font-semibold">
                  {l.kind === "TRANSFER_OUT" || l.kind === "TRANSFER_IN" || l.kind === "BILL" ? (
                    <Link
                      href={l.kind === "BILL" ? `/bills?id=${l.id}` : `/receipt?id=${l.id}`}
                      className="underline-offset-4 hover:underline"
                      aria-label={`${l.title}, view ${l.kind === "BILL" ? "bill" : "receipt"}`}
                    >
                      {l.title}
                    </Link>
                  ) : (
                    l.title
                  )}
                </p>
                <p className="m-0 text-sm text-muted">
                  {formatDateTime(l.at)}
                  {statusWords[l.status] ? <> · <span className="font-semibold text-warning">{statusWords[l.status]}</span></> : null}
                </p>
              </div>
              <span className={`amount shrink-0 font-semibold ${l.deltaKobo > 0 ? "text-positive" : "text-ink"}`}>
                {hidden ? "• • •" : l.deltaKobo === 0 ? formatKobo(l.amountKobo) : formatDelta(l.deltaKobo)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
