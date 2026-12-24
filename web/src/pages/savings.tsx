import { useCallback, useState, type FormEvent } from "react";
import { AppShell } from "@/components/AppShell";
import { Approve } from "@/components/Approve";
import { Button } from "@/components/Button";
import { Field } from "@/components/Field";
import { Icon } from "@/components/Icon";
import { Status } from "@/components/Status";
import { call, explain, type Goal, type Goals, type Me, type Problem, type Result } from "@/lib/api";
import { refusal, type Proof } from "@/lib/approval";
import { formatDate, formatKobo, toKobo } from "@/lib/money";
import { useKeyedCall } from "@/lib/useKeyedCall";
import { useSession } from "@/lib/useSession";
import { useStatus } from "@/lib/useStatus";

const moneyErrors: Record<string, string> = {
  INSUFFICIENT_FUNDS: "There is not enough available for that. Money on hold or in savings is not available to spend.",
  GOAL_NOT_EMPTY: "Withdraw everything from the goal before closing it.",
  NOT_AVAILABLE: "That goal is already closed.",
};

function moneyError(result: Result<unknown> | null, fallback: string): string {
  const code = (result?.data as Partial<Problem> | null)?.code;
  if (!result) return "We didn’t hear back. Press the same button again: it repeats the same request and cannot move money twice.";
  return (code && moneyErrors[code]) || explain(result, fallback);
}

export default function Savings() {
  const status = useStatus();
  const [goals, setGoals] = useState<Goal[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const keyed = useKeyedCall();

  const load = useCallback(async (_me: Me, isCurrent: () => boolean) => {
    const g = await call<Goals>("savings");
    if (isCurrent() && g.status === 200 && g.data) setGoals(g.data.goals.filter((x) => x.status === "OPEN"));
  }, []);
  const session = useSession(load);
  const csrf = session.csrf.current;
  const total = goals?.reduce((sum, g) => sum + g.balanceKobo, 0) ?? 0;

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const name = String(data.get("name") ?? "").trim();
    const targetKobo = toKobo(String(data.get("target") ?? ""));
    const targetDate = String(data.get("date") ?? "") || null;
    if (!name || !targetKobo) {
      status.say("Give the goal a name and a target amount.");
      return;
    }
    setBusy("create");
    try {
      const result = await call<{ id: string }>("savings", { method: "POST", csrf, body: { name, targetKobo, targetDate } }).catch(() => null);
      if (result?.status === 401) return session.ended();
      if (result?.status === 201) {
        form.reset();
        status.say(`${name} created. Add money whenever you like.`, "ok");
      } else status.say(moneyError(result, "We could not create that goal."));
      await session.refresh();
    } finally {
      setBusy(null);
    }
  }

  const [pending, setPending] = useState<{ goal: Goal; deposit: boolean; amountKobo: number; clear: () => void } | null>(null);

  // Add and Withdraw first show what will happen; the money moves only after approval.
  function move(goal: Goal, deposit: boolean, text: string, clear: () => void) {
    if (busy) return;
    const amountKobo = toKobo(text);
    if (!amountKobo) {
      status.say("Enter an amount in naira, with up to two decimal places.");
      return;
    }
    status.say("");
    setPending({ goal, deposit, amountKobo, clear });
  }

  async function approveMove(p: { goal: Goal; deposit: boolean; amountKobo: number; clear: () => void }, proof: Proof): Promise<Result<unknown> | null> {
    setBusy(p.goal.id);
    try {
      const result = await keyed<unknown>(`savings/${p.goal.id}/${p.deposit ? "deposits" : "withdrawals"}`, csrf, { amountKobo: p.amountKobo }, proof);
      if (refusal(result)) return result;
      setPending(null);
      if (result?.status === 401) {
        session.ended();
        return null;
      }
      if (result && (result.status === 201 || result.status === 200)) {
        p.clear();
        status.say(`${p.deposit ? "Added" : "Withdrew"} ${formatKobo(p.amountKobo)} ${p.deposit ? "to" : "from"} ${p.goal.name}.`, "ok");
      } else status.say(moneyError(result, "That savings movement could not be completed."));
      await session.refresh();
      return result;
    } finally {
      setBusy(null);
    }
  }

  async function close(goal: Goal) {
    if (busy) return;
    setBusy(goal.id);
    try {
      const result = await call(`savings/${goal.id}/close`, { method: "POST", csrf }).catch(() => null);
      if (result?.status === 401) return session.ended();
      if (result?.status === 200) status.say(`${goal.name} closed.`, "ok");
      else status.say(moneyError(result, "We could not close that goal."));
      await session.refresh();
    } finally {
      setBusy(null);
    }
  }

  return (
    <AppShell session={session} current="savings" title="Savings">
      <div className="animate-rise">
        <h1 className="m-0 text-[clamp(30px,4vw,42px)] font-extrabold">Savings</h1>
        <p className="m-0 mt-2 text-lg text-muted">Give your savings a name. Set a target and track each contribution.</p>
      </div>
      <Status ref={status.ref} message={status.message} tone={status.tone} />

      {pending ? (
        <section aria-labelledby="move-title" className="rounded-[var(--radius-panel)] border border-brand/40 bg-card p-6" data-testid="savings-approve">
          <h2 id="move-title" className="m-0 text-xl">
            {pending.deposit ? `Add ${formatKobo(pending.amountKobo)} to ${pending.goal.name}?` : `Withdraw ${formatKobo(pending.amountKobo)} from ${pending.goal.name}?`}
          </h2>
          <p className="m-0 mt-1 text-[15px] text-muted">
            {pending.deposit ? "From your wallet to this goal. Saving doesn’t use your daily sending limit." : "From this goal back to your wallet."} No fee.
          </p>
          <Approve
            operation={pending.deposit ? "SAVINGS_DEPOSIT" : "SAVINGS_WITHDRAWAL"}
            subject={`${pending.goal.id}:${pending.amountKobo}`}
            csrf={csrf}
            busy={busy !== null}
            confirmLabel={pending.deposit ? "Add with PIN" : "Withdraw with PIN"}
            onCancel={() => setPending(null)}
            submit={(proof) => approveMove(pending, proof)}
          />
        </section>
      ) : null}

      <div className="grid items-start gap-6 lg:grid-cols-[1.35fr_1fr] [&>*]:min-w-0">
        <section aria-labelledby="goals-title" className="grid gap-4">
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <h2 id="goals-title" className="m-0 text-xl">
              Your goals
            </h2>
            {goals?.length ? (
              <p className="m-0 text-muted" data-testid="savings-total">
                <span className="amount font-semibold text-ink">{formatKobo(total)}</span> saved in all
              </p>
            ) : null}
          </div>
          {!goals ? (
            <p className="m-0 h-40 animate-shimmer rounded-[var(--radius-panel)] bg-soft" aria-label="Loading" />
          ) : goals.length === 0 ? (
            <p className="m-0 rounded-[var(--radius-panel)] border border-dashed border-line bg-card p-6 text-muted" data-testid="no-goals">
              No goals yet. Start one with a name like “New laptop” and a target.
            </p>
          ) : (
            <ul className="m-0 grid list-none gap-4 p-0" data-testid="goals">
              {goals.map((g) => (
                <GoalCard key={g.id} goal={g} busy={busy === g.id} onMove={move} onClose={close} />
              ))}
            </ul>
          )}
        </section>

        <aside className="grid gap-4 [&>*]:min-w-0" aria-label="Start a goal">
          <section aria-labelledby="new-goal-title" className="rounded-[var(--radius-panel)] border border-line bg-card p-6">
            <h2 id="new-goal-title" className="m-0 text-xl">
              Start a goal
            </h2>
            <form method="post" onSubmit={create} noValidate className="mt-4 grid gap-4" data-testid="goal-form">
              <Field label="Goal name" name="name" maxLength={40} autoComplete="off" placeholder="New laptop" />
              <Field label="Target in naira" name="target" inputMode="decimal" maxLength={14} autoComplete="off" placeholder="100,000" className="amount" />
              <Field label="Target date (optional)" name="date" type="date" />
              <Button type="submit" disabled={busy === "create"} className="justify-self-start">
                <Icon name="save" /> {busy === "create" ? "Creating…" : "Create goal"}
              </Button>
            </form>
            <p className="m-0 mt-4 text-sm text-muted">Saving never counts against your daily sending limit. Up to ten goals. Simulated funds only.</p>
          </section>
        </aside>
      </div>
    </AppShell>
  );
}

function GoalCard({
  goal,
  busy,
  onMove,
  onClose,
}: {
  goal: Goal;
  busy: boolean;
  onMove: (goal: Goal, deposit: boolean, text: string, clear: () => void) => void;
  onClose: (goal: Goal) => void;
}) {
  const [amount, setAmount] = useState("");
  const toGo = Math.max(0, goal.targetKobo - goal.balanceKobo);
  const id = `goal-${goal.id}`;
  return (
    <li className="rounded-[var(--radius-panel)] border border-line bg-card p-6" data-testid="goal" data-goal={goal.name}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="m-0 truncate text-xl">{goal.name}</h3>
          {goal.targetDate ? <p className="m-0 mt-1 text-sm text-muted">By {formatDate(goal.targetDate)}</p> : null}
          <p className="m-0 mt-1 text-[15px] font-semibold" data-testid="goal-story">
            {goal.reached ? <>Target reached for {goal.name}.</> : <><span className="amount">{formatKobo(toGo)}</span> to go for {goal.name}.</>}
          </p>
        </div>
        <span className={`shrink-0 rounded-full px-3 py-1 text-sm font-semibold ${goal.reached ? "bg-accent text-on-accent" : "bg-soft"}`} data-testid="goal-percent">
          {goal.reached ? "Target reached" : `${goal.progressPercent}%`}
        </span>
      </div>
      <p className="m-0 mt-4 text-[15px]" data-testid="goal-amounts">
        <strong className="amount">{formatKobo(goal.balanceKobo)}</strong> saved ·{" "}
        {goal.reached ? "your money stays here until you withdraw it" : <><span className="amount">{formatKobo(toGo)}</span> to go</>}
        <span className="text-muted"> · target {formatKobo(goal.targetKobo)}</span>
      </p>
      <progress className="goal mt-3 block" max={goal.targetKobo} value={Math.min(goal.balanceKobo, goal.targetKobo)} aria-label={`${goal.name} progress`} />
      <div className="mt-4 flex flex-wrap items-end gap-2">
        <div className="grid min-w-[9rem] flex-1 gap-1">
          <label htmlFor={id} className="text-sm font-semibold">
            Amount
          </label>
          <input
            id={id}
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            inputMode="decimal"
            maxLength={14}
            autoComplete="off"
            placeholder="0.00"
            className="amount min-h-11 w-full rounded-[var(--radius-control)] border border-line bg-card px-3 text-ink"
          />
        </div>
        <Button size="sm" disabled={busy} onClick={() => onMove(goal, true, amount, () => setAmount(""))}>
          Add
        </Button>
        <Button size="sm" variant="outline" disabled={busy || goal.balanceKobo === 0} onClick={() => onMove(goal, false, amount, () => setAmount(""))}>
          Withdraw
        </Button>
        <Button size="sm" variant="ghost" disabled={busy} onClick={() => onClose(goal)} title={goal.balanceKobo ? "Withdraw everything first" : undefined}>
          Close goal
        </Button>
      </div>
    </li>
  );
}
