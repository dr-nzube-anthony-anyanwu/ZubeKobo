import Head from "next/head";
import { useRouter } from "next/router";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppShell, destinations } from "@/components/AppShell";
import { Weave } from "@/components/Brand";
import { Button, PlainLinkButton } from "@/components/Button";
import { Icon } from "@/components/Icon";
import { Status } from "@/components/Status";
import { call, type Goals, type Inbox, type Limits, type Loans, type Me, type Statement, type StatementLine } from "@/lib/api";
import { formatDate, formatDateTime, formatDelta, formatKobo } from "@/lib/money";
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
  inbox: Inbox | null;
  bills: boolean;
};

type Phase = "loading" | "ready" | "offline";

export default function Dashboard() {
  const router = useRouter();
  const status = useStatus();
  const [phase, setPhase] = useState<Phase>("loading");
  const [me, setMe] = useState<Me | null>(null);
  const [data, setData] = useState<Data>({ limits: null, goals: null, loans: null, lines: null, inbox: null, bills: false });
  const [hidden, setHidden] = useState(false);
  const [busy, setBusy] = useState(false);
  const csrf = useRef<string | null>(null);
  const lastActivity = useRef(0);
  // A newer load or a sign-out makes older replies stale, so they never overwrite newer state.
  const generation = useRef(0);

  const ended = useCallback(() => {
    csrf.current = null;
    router.replace("/login?notice=ended");
  }, [router]);

  const load = useCallback(async () => {
    const mine = ++generation.current;
    try {
      const self = await call<Me>("me");
      if (mine !== generation.current) return;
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
      const [limits, savings, loans, statement, inbox, billers] = await Promise.all([
        call<Limits>("limits"),
        call<Goals>("savings"),
        call<Loans>("loans"),
        call<Statement>("statement?limit=5"),
        call<Inbox>("inbox"),
        call<unknown>("billers"),
      ]);
      if (mine !== generation.current) return;
      if ([limits, savings, loans, statement, inbox].some((r) => r.status === 401)) {
        ended();
        return;
      }
      setData({
        limits: limits.status === 200 ? limits.data : null,
        goals: savings.status === 200 && savings.data ? savings.data.goals.filter((g) => g.status === "OPEN") : null,
        loans: loans.status === 200 ? loans.data : null,
        lines: statement.status === 200 && statement.data ? statement.data.items : null,
        inbox: inbox.status === 200 ? inbox.data : null,
        bills: billers.status === 200,
      });
    } catch {
      if (mine === generation.current) setPhase("offline");
    }
  }, [router, ended]);

  useEffect(() => {
    load();
  }, [load]);

  // Only real interaction keeps a login alive, at most once every five minutes (as the current pages).
  useEffect(() => {
    async function activity(event: Event) {
      if (event.target instanceof Element && event.target.closest("[data-signout]")) return;
      if (!csrf.current || Date.now() - lastActivity.current < 300_000) return;
      lastActivity.current = Date.now();
      const mine = generation.current;
      try {
        const result = await call("activity", { method: "POST", csrf: csrf.current });
        if (mine !== generation.current) return;
        if (result.status === 401 || result.status === 403) ended();
      } catch {
        /* offline: try again on the next interaction */
      }
    }
    function visible() {
      if (!document.hidden) load();
    }
    document.addEventListener("click", activity, { passive: true });
    document.addEventListener("keydown", activity, { passive: true });
    document.addEventListener("visibilitychange", visible);
    return () => {
      document.removeEventListener("click", activity);
      document.removeEventListener("keydown", activity);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [load, ended]);

  async function signOut() {
    if (busy) return;
    setBusy(true);
    generation.current++;
    try {
      await call("logout", { method: "POST", csrf: csrf.current });
    } catch {
      /* signed out locally below */
    }
    csrf.current = null;
    router.replace("/login?notice=signedout");
  }

  async function copyReference() {
    if (!me) return;
    try {
      await navigator.clipboard.writeText(me.wallet.reference);
      status.say("Wallet reference copied.", "ok");
    } catch {
      status.say("Copy is not available here. Select the reference to copy it.");
    }
  }

  const unread = data.inbox ? data.inbox.unread + data.inbox.reminders.length : 0;
  const held = me ? me.wallet.postedKobo - me.wallet.availableKobo : 0;

  return (
    <>
      <Head>
        <title>{me ? "Home · ZubeKobo" : "Your wallet · ZubeKobo"}</title>
      </Head>
      <AppShell
        bills={data.bills}
        top={
          me ? (
            <>
              <a
                href="/#inbox"
                className="relative inline-flex size-11 items-center justify-center rounded-full border border-line bg-card"
                aria-label={unread ? `Inbox, ${unread} new` : "Inbox"}
              >
                <Icon name="bell" />
                {unread ? (
                  <span className="absolute -right-1 -top-1 grid min-w-5 place-items-center rounded-full bg-accent px-1 text-xs font-bold text-on-accent" aria-hidden="true">
                    {unread}
                  </span>
                ) : null}
              </a>
              <Button variant="outline" size="sm" onClick={signOut} disabled={busy} data-signout>
                <Icon name="logout" /> Sign out
              </Button>
            </>
          ) : null
        }
      >
        <main id="main" className="mx-auto grid w-full max-w-[1080px] gap-6 px-[5%] py-8 lg:px-10">
          {phase === "loading" ? <Loading /> : null}
          {phase === "offline" ? (
            <section className="rounded-[var(--radius-panel)] border border-line bg-card p-8 text-center">
              <h1 className="m-0 text-3xl">We can’t reach ZubeKobo</h1>
              <p className="mx-auto mt-3 max-w-[42ch] text-muted">Check that the local server is running, then try again. Your wallet is safe.</p>
              <Button className="mt-4" onClick={() => { setPhase("loading"); load(); }}>
                Try again
              </Button>
            </section>
          ) : null}
          {phase === "ready" && me ? (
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
                      Available balance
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
                  {held > 0 && !hidden ? (
                    <p className="m-0 mt-1 text-sm text-mist" data-testid="held">
                      <span className="amount">{formatKobo(held)}</span> on hold for pending bills
                    </p>
                  ) : null}
                  <div className="mt-8 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
                    <span className="text-mist">Wallet reference</span>
                    <code className="break-all font-mono text-[13px] text-white" data-testid="reference">
                      {me.wallet.reference}
                    </code>
                    <button type="button" onClick={copyReference} className="inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 font-semibold text-lime hover:bg-white/10">
                      <Icon name="copy" className="size-4" /> Copy
                    </button>
                  </div>
                </section>

                <section aria-labelledby="actions-title" className="rounded-[var(--radius-panel)] border border-line bg-card p-6">
                  <h2 id="actions-title" className="m-0 text-xl">
                    What would you like to do?
                  </h2>
                  <ul className="m-0 mt-4 grid list-none grid-cols-2 gap-3 p-0">
                    {destinations
                      .filter((d) => d.href !== "/#statement" && (data.bills || d.href !== "/#bills"))
                      .map((d) => (
                        <li key={d.href}>
                          <a href={d.href} className="flex min-h-[88px] flex-col justify-between gap-2 rounded-2xl bg-soft p-4 font-semibold text-ink transition hover:-translate-y-0.5 hover:shadow-[0_8px_22px_#001e1b1f]">
                            <span className="grid size-10 place-items-center rounded-xl bg-card text-emerald">
                              <Icon name={d.icon} />
                            </span>
                            {d.label}
                          </a>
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
        </main>
      </AppShell>
    </>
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
          <p className="m-0 text-ink">Finish setup to start sending money. It takes a minute with sample details.</p>
          <PlainLinkButton href="/#setup" size="sm" className="mt-4 self-start">
            <Icon name="shield" /> Finish setup
          </PlainLinkButton>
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
          <a href="/#limits" className="mt-4 self-start font-semibold underline underline-offset-4">
            View limits
          </a>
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
          <a href="/#loans" className="mt-4 self-start font-semibold underline underline-offset-4">
            View schedule
          </a>
        </>
      ) : (
        <>
          <p className="m-0 text-ink">No active loan. Check the full schedule of a simulated loan before you decide.</p>
          <PlainLinkButton href="/#loans" variant="outline" size="sm" className="mt-4 self-start">
            See a quote
          </PlainLinkButton>
        </>
      )}
    </Card>
  );
}

function GoalsCard({ goals }: { goals: Goals["goals"] | null }) {
  return (
    <Card id="goals-title" title="Savings goals" action={goals && goals.length ? <a href="/#savings" className="text-sm font-semibold underline underline-offset-4">Manage</a> : null}>
      {!goals ? (
        <Pending />
      ) : goals.length === 0 ? (
        <>
          <p className="m-0 text-ink">Give your savings a name. Set a target and track each contribution.</p>
          <PlainLinkButton href="/#savings" size="sm" className="mt-4 self-start">
            <Icon name="save" /> Start a goal
          </PlainLinkButton>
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
    <Card id="activity-title" title="Recent activity" action={<a href="/#statement" className="text-sm font-semibold underline underline-offset-4">Full statement</a>}>
      {!lines ? (
        <Pending />
      ) : lines.length === 0 ? (
        <p className="m-0 text-muted">No activity yet. Your first payment will appear here.</p>
      ) : (
        <ul className="m-0 list-none p-0" data-testid="activity">
          {lines.map((l) => (
            <li key={l.id} className="flex items-center justify-between gap-3 border-t border-line py-3 first:border-t-0 first:pt-0">
              <div className="min-w-0">
                <p className="m-0 truncate font-semibold">{l.title}</p>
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

function Loading() {
  return (
    <div className="grid gap-6" role="status" aria-label="Loading your wallet">
      <div className="h-10 w-64 animate-shimmer rounded-xl bg-soft" />
      <div className="grid gap-6 lg:grid-cols-[1.25fr_1fr]">
        <div className="h-56 animate-shimmer rounded-[var(--radius-panel)] bg-soft" />
        <div className="h-56 animate-shimmer rounded-[var(--radius-panel)] bg-soft" />
      </div>
      <span className="sr-only">Loading your wallet…</span>
    </div>
  );
}
