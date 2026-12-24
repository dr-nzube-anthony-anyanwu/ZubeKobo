import Link from "next/link";
import { useCallback, useRef, useState, type FormEvent } from "react";
import { AppShell } from "@/components/AppShell";
import { Mark } from "@/components/Brand";
import { Button } from "@/components/Button";
import { Icon } from "@/components/Icon";
import { Status } from "@/components/Status";
import type { components } from "@/lib/openapi";
import { call, type Me, type Statement, type StatementLine } from "@/lib/api";
import { formatAccountNumber } from "@/lib/accountNumber";
import { kindLabels, statementCsv } from "@/lib/csv";
import { formatDateTime, formatDelta, formatKobo } from "@/lib/money";
import { useSession } from "@/lib/useSession";
import { useStatus } from "@/lib/useStatus";

type Period = components["schemas"]["StatementPeriod"];

const groups = [
  ["", "Everything"],
  ["TRANSFERS", "Transfers"],
  ["BILLS", "Bills"],
  ["SAVINGS", "Savings"],
  ["LOANS", "Loans"],
] as const;
const statusLabels: Record<string, string> = {
  DECLINED: "Declined · no money moved",
  PENDING: "Pending · money on hold",
  FAILED: "Failed · money returned",
};
const lagosDay = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos", year: "numeric", month: "2-digit", day: "2-digit" });

type Filters = { group: string; q: string; from: string; to: string };

export default function StatementPage() {
  const status = useStatus();
  const [lines, setLines] = useState<StatementLine[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [filters, setFilters] = useState<Filters>({ group: "", q: "", from: "", to: "" });
  const [printable, setPrintable] = useState<Period | null>(null);
  const [busy, setBusy] = useState(false);
  // Only the latest request may change the list, so Apply, Clear and Load more never mix results.
  const run = useRef(0);

  const fetchPage = useCallback(async (f: Filters, after: string | null) => {
    const mine = ++run.current;
    const params = new URLSearchParams();
    if (f.group) params.set("group", f.group);
    if (f.q.trim()) params.set("q", f.q.trim());
    if (f.from) params.set("from", f.from);
    if (f.to) params.set("to", f.to);
    params.set("limit", "20");
    if (after) params.set("cursor", after);
    const result = await call<Statement>("statement?" + params).catch(() => null);
    if (mine !== run.current) return null;
    if (result?.status === 400) {
      status.say("Check the dates and search, then try again.");
      return null;
    }
    return result?.status === 200 ? result.data : null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const load = useCallback(
    async (_me: Me, isCurrent: () => boolean) => {
      const page = await fetchPage(filters, null);
      if (!isCurrent() || !page) return;
      setLines(page.items);
      setCursor(page.nextCursor ?? null);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [fetchPage],
  );
  const session = useSession(load);

  async function apply(next: Filters) {
    setFilters(next);
    setLines(null);
    const page = await fetchPage(next, null);
    if (!page) {
      setLines([]);
      return;
    }
    setLines(page.items);
    setCursor(page.nextCursor ?? null);
  }

  async function more() {
    if (!cursor || busy) return;
    setBusy(true);
    try {
      const page = await fetchPage(filters, cursor);
      if (page) {
        setLines((current) => [...(current ?? []), ...page.items]);
        setCursor(page.nextCursor ?? null);
      }
    } finally {
      setBusy(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const d = new FormData(event.currentTarget);
    apply({ group: String(d.get("group") ?? ""), q: String(d.get("q") ?? ""), from: String(d.get("from") ?? ""), to: String(d.get("to") ?? "") });
  }

  // The period for print and download: the chosen dates, or this month so far (Lagos days).
  async function period(): Promise<Period | null> {
    const today = lagosDay.format(new Date());
    const from = filters.from || today.slice(0, 8) + "01";
    const to = filters.to || today;
    const result = await call<Period>(`statement/period?from=${from}&to=${to}`).catch(() => null);
    if (result?.status === 200 && result.data) return result.data;
    status.say(result?.status === 400 ? "Choose a period of at most one year, with the start before the end." : "The statement is not available right now.");
    return null;
  }

  async function print() {
    const p = await period();
    if (!p) return;
    setPrintable(p);
    requestAnimationFrame(() => requestAnimationFrame(() => window.print()));
  }

  async function download() {
    const p = await period();
    if (!p || !session.me) return;
    const blob = new Blob([statementCsv(p, session.me.wallet.accountNumber, formatDateTime)], { type: "text/csv;charset=utf-8" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `zubekobo-statement-${p.from}-to-${p.to}.csv`;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    status.say("Statement downloaded.", "ok");
  }

  const filtered = !!(filters.group || filters.q || filters.from || filters.to);

  return (
    <AppShell session={session} current="statement" title="Statement">
      <div className="no-print animate-rise">
        <h1 className="m-0 text-[clamp(30px,4vw,42px)] font-extrabold">Statement</h1>
        <p className="m-0 mt-2 text-lg text-muted">Every movement in your wallet, newest first. Follow this payment from review to receipt: open any line.</p>
      </div>
      <Status ref={status.ref} message={status.message} tone={status.tone} />

      <section aria-labelledby="filter-title" className="no-print rounded-[var(--radius-panel)] border border-line bg-card p-5">
        <h2 id="filter-title" className="sr-only">
          Filter
        </h2>
        <form method="post" onSubmit={submit} noValidate className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_1.4fr_1fr_1fr_auto] lg:items-end" data-testid="filters">
          <label className="grid gap-1 text-sm font-semibold">
            Show
            <select name="group" defaultValue="" className="min-h-11 rounded-[var(--radius-control)] border border-line bg-card px-3 text-base font-normal text-ink">
              {groups.map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1 text-sm font-semibold">
            Search
            <input name="q" maxLength={40} placeholder="Name, reference or 5,000" className="min-h-11 rounded-[var(--radius-control)] border border-line bg-card px-3 text-base font-normal text-ink" />
          </label>
          <label className="grid gap-1 text-sm font-semibold">
            From
            <input name="from" type="date" className="min-h-11 min-w-0 rounded-[var(--radius-control)] border border-line bg-card px-3 text-base font-normal text-ink" />
          </label>
          <label className="grid gap-1 text-sm font-semibold">
            To
            <input name="to" type="date" className="min-h-11 min-w-0 rounded-[var(--radius-control)] border border-line bg-card px-3 text-base font-normal text-ink" />
          </label>
          <div className="flex gap-2">
            <Button type="submit" size="sm">
              Apply
            </Button>
            <Button type="reset" size="sm" variant="ghost" onClick={() => apply({ group: "", q: "", from: "", to: "" })}>
              Clear
            </Button>
          </div>
        </form>
      </section>

      <section aria-labelledby="lines-title" className="no-print rounded-[var(--radius-panel)] border border-line bg-card p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="lines-title" className="m-0 text-xl">
            {filtered ? "Matching movements" : "All movements"}
          </h2>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={print}>
              <Icon name="receipt" /> Print statement
            </Button>
            <Button size="sm" variant="outline" onClick={download} data-testid="download-csv">
              <Icon name="arrowDown" /> Download CSV
            </Button>
          </div>
        </div>
        <p className="m-0 mt-1 text-sm text-muted">Print and download cover the dates you chose, or this month so far.</p>
        {!lines ? (
          <p className="m-0 mt-4 h-24 animate-shimmer rounded-xl bg-soft" aria-label="Loading" />
        ) : lines.length === 0 ? (
          <p className="m-0 mt-4 text-muted" data-testid="statement-empty">
            {filtered ? "Nothing matches. Try other filters or clear them." : "No movements yet."}
          </p>
        ) : (
          <ul className="m-0 mt-4 list-none p-0" data-testid="statement">
            {lines.map((l) => (
              <Line key={l.id} line={l} />
            ))}
          </ul>
        )}
        {cursor ? (
          <Button size="sm" variant="outline" className="mt-4" onClick={more} disabled={busy} data-testid="more">
            {busy ? "Loading…" : "Load more"}
          </Button>
        ) : null}
      </section>

      {printable && session.me ? <Printable p={printable} number={session.me.wallet.accountNumber} /> : null}
    </AppShell>
  );
}

function Line({ line }: { line: StatementLine }) {
  const link = line.kind === "BILL" ? `/bills?id=${line.id}` : line.kind.startsWith("TRANSFER") && line.status === "POSTED" ? `/receipt?id=${line.id}` : null;
  const amount = line.status === "POSTED" ? formatDelta(line.deltaKobo) : formatKobo(line.amountKobo);
  const body = (
    <>
      <span className="min-w-0">
        <span className="block truncate font-semibold">{line.title}</span>
        <span className="block text-sm text-muted">
          {[kindLabels[line.kind], formatDateTime(line.at)].join(" · ")}
          {statusLabels[line.status] ? <span className="font-semibold text-warning"> · {statusLabels[line.status]}</span> : null}
          {line.detail ? <span className="hidden sm:inline"> · {line.detail}</span> : null}
        </span>
      </span>
      <span className={`amount shrink-0 font-semibold ${line.status === "POSTED" && line.deltaKobo > 0 ? "text-positive" : ""}`}>{amount}</span>
    </>
  );
  return (
    <li className="border-t border-line first:border-t-0" data-kind={line.kind} data-status={line.status}>
      {link ? (
        <Link href={link} className="flex items-center justify-between gap-3 py-3 hover:bg-soft/60">
          {body}
        </Link>
      ) : (
        <div className="flex items-center justify-between gap-3 py-3">{body}</div>
      )}
    </li>
  );
}

/** The printed statement. Only this prints; it always says it is a simulation. */
function Printable({ p, number }: { p: Period; number: string }) {
  return (
    <section className="print-only print-receipt bg-white p-8 text-[#082F29]" aria-label="Printable statement" data-testid="printable">
      <div className="flex items-center justify-between gap-4 border-b border-[#D4E1D9] pb-4">
        <span className="flex items-center gap-2 font-heading text-xl font-extrabold">
          <Mark className="w-9" /> ZubeKobo
        </span>
        <span className="text-sm font-semibold">Simulated account statement</span>
      </div>
      <h2 className="m-0 mt-4 text-2xl">{p.displayName}</h2>
      <p className="m-0 mt-1 text-sm">
        Account number {formatAccountNumber(number)} · Period {p.from} to {p.to} (Lagos time) · produced {formatDateTime(p.generatedAt)}
      </p>
      <p className="m-0 mt-1 text-sm">
        Opening balance {formatKobo(p.openingKobo)} · Closing balance {formatKobo(p.closingKobo)}
      </p>
      <table className="mt-4 w-full border-collapse text-left text-sm">
        <thead>
          <tr className="border-b border-[#D4E1D9]">
            {["Date", "Description", "Status", "Money in", "Money out"].map((h) => (
              <th key={h} className="py-2 pr-3 font-semibold">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {p.lines.map((l) => (
            <tr key={l.id} className="border-b border-[#EEF4E8]">
              <td className="py-1.5 pr-3">{formatDateTime(l.at)}</td>
              <td className="py-1.5 pr-3">
                {l.title}
                {l.detail ? ` · ${l.detail}` : ""}
              </td>
              <td className="py-1.5 pr-3">{l.status === "POSTED" ? "Completed" : statusLabels[l.status]}</td>
              <td className="amount py-1.5 pr-3">{l.deltaKobo > 0 ? formatKobo(l.deltaKobo) : ""}</td>
              <td className="amount py-1.5">{l.deltaKobo < 0 ? formatKobo(-l.deltaKobo) : ""}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="m-0 mt-4 text-xs">
        {p.truncated ? "Only the first 1,000 items are shown. Choose a shorter period. " : ""}Simulation only. No real money moved. This is not an
        official bank statement.
      </p>
    </section>
  );
}
