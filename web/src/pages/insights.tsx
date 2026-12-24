import Link from "next/link";
import { useCallback, useRef, useState, type ReactNode } from "react";
import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/Button";
import { call, type Insights, type Me } from "@/lib/api";
import { formatKobo } from "@/lib/money";
import { useSession } from "@/lib/useSession";

// M4 / P6: where your money went this month, from your own posted statement only. Java computes every
// number; the summary is AI text that passed ZubeKobo's checks against these numbers, or a template.

function parts(text: string): [number, number, number] {
  const [y = 1970, m = 1, d = 1] = text.split("-").map(Number);
  return [y, m, d];
}

function monthLabel(month: string) {
  const [y, m] = parts(month);
  return new Intl.DateTimeFormat("en-NG", { month: "long", year: "numeric", timeZone: "UTC" }).format(Date.UTC(y, m - 1, 1));
}

function shift(month: string, by: number) {
  const [y, m] = parts(month);
  const d = new Date(Date.UTC(y, m - 1 + by, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

export default function InsightsPage() {
  const [data, setData] = useState<Insights | null>(null);
  const [month, setMonth] = useState<string | null>(null);
  const [current, setCurrent] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  const tries = useRef(0);
  const shownMonth = useRef<string | null>(null);
  const fetchMonth = useCallback(async (m: string | null, again = false) => {
    if (!again) tries.current = 0;
    if (again && shownMonth.current !== m) return;  // the reader moved to another month meanwhile
    const r = await call<Insights>(m ? `insights?month=${m}` : "insights").catch(() => null);
    if (again && shownMonth.current !== m) return;
    if (r?.status === 200 && r.data) {
      shownMonth.current = r.data.month;
      setData(r.data);
      setMonth(r.data.month);
      setCurrent((c) => c ?? r.data!.month);
      setFailed(false);
      // M4: the AI summary is written in the background; look again a few times while it is.
      if (r.data.summary.updating && tries.current < 4) {
        tries.current += 1;
        const shown = r.data.month;
        setTimeout(() => void fetchMonth(shown, true), 2500);
      }
    } else {
      setFailed(true);
    }
  }, []);
  const load = useCallback(async (_me: Me, isCurrent: () => boolean) => {
    if (isCurrent()) await fetchMonth(null);
  }, [fetchMonth]);
  const session = useSession(load);

  const oldest = current ? shift(current, -12) : null;
  return (
    <AppShell session={session} current="insights" title="Insights">
      <div>
        <h1 className="m-0 text-[clamp(30px,4vw,42px)] font-extrabold">Insights</h1>
        <p className="m-0 mt-2 text-lg text-muted">What changed since last month? Your money in and out, from your own statement.</p>
      </div>
      {failed ? <p className="m-0 rounded-2xl border border-error/40 bg-card p-4 text-error" role="status">We couldn’t load your insights. Please try again.</p> : null}
      {!data ? (
        failed ? null : <p className="m-0 h-48 animate-shimmer rounded-[var(--radius-panel)] bg-soft" aria-label="Loading" />
      ) : (
        <div className="grid gap-6 [&>*]:min-w-0" data-testid="insights">
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Choose a month">
            <Button size="sm" variant="outline" onClick={() => month && fetchMonth(shift(month, -1))} disabled={!month || month === oldest} data-testid="month-prev">
              ← Earlier
            </Button>
            <h2 className="m-0 min-w-40 text-center text-xl" data-testid="month-label" aria-live="polite">{monthLabel(data.month)}</h2>
            <Button size="sm" variant="outline" onClick={() => month && fetchMonth(shift(month, 1))} disabled={!month || month === current} data-testid="month-next">
              Later →
            </Button>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Tile label="Money in" value={formatKobo(data.moneyInKobo)} testid="money-in" />
            <Tile
              label="Money out"
              value={formatKobo(data.moneyOutKobo)}
              testid="money-out"
              note={data.previousOutKobo > 0 ? compare(data.moneyOutKobo, data.previousOutKobo) : "Nothing went out last month, so there is no comparison yet."}
            />
          </div>

          <section aria-labelledby="summary-title" className="rounded-[var(--radius-panel)] border border-line bg-card p-6">
            <h3 id="summary-title" className="m-0 text-lg">This month in a sentence</h3>
            <p className="m-0 mt-2 text-[17px]" data-testid="summary">{data.summary.text}</p>
            <p className="m-0 mt-2 text-xs text-muted" data-testid="summary-source">
              {data.summary.source === "MODEL"
                ? "Written by AI from the totals on this page only, then checked by ZubeKobo. It is not financial advice."
                : "Written by ZubeKobo from the totals on this page."}
            </p>
          </section>

          <section aria-labelledby="out-title" className="rounded-[var(--radius-panel)] border border-line bg-card p-6">
            <h3 id="out-title" className="m-0 text-lg">Where your money went</h3>
            {data.out.length ? <Ranked rows={data.out} testid="out-bars" /> : <p className="m-0 mt-2 text-muted">No money went out this month.</p>}
            {data.in.length ? (
              <>
                <h4 className="m-0 mt-6 text-base">Where it came from</h4>
                <Ranked rows={data.in} testid="in-bars" />
              </>
            ) : null}
          </section>

          <section aria-labelledby="days-title" className="rounded-[var(--radius-panel)] border border-line bg-card p-6">
            <h3 id="days-title" className="m-0 text-lg">Money out, day by day</h3>
            <DayColumns days={data.days} />
          </section>

          <p className="m-0 text-sm text-muted">
            Totals count posted money only: transfers waiting for a check, pending bills and declined payments are not included. See every line in your <Link href="/statement" className="font-semibold underline underline-offset-4">statement</Link>. Simulation: fictional money only.
          </p>
        </div>
      )}
    </AppShell>
  );
}

function compare(now: number, before: number) {
  if (now === before) return `The same as last month (${formatKobo(before)}).`;
  return `${now > before ? "More" : "Less"} than last month (${formatKobo(before)}).`;
}

function Tile({ label, value, note, testid }: { label: string; value: string; note?: string; testid: string }) {
  return (
    <div className="rounded-[var(--radius-panel)] border border-line bg-card p-5" data-testid={testid}>
      <p className="m-0 text-sm text-muted">{label}</p>
      <p className="amount m-0 mt-1 text-3xl font-bold">{value}</p>
      {note ? <p className="m-0 mt-1 text-sm text-muted">{note}</p> : null}
    </div>
  );
}

// Ranked horizontal bars, largest first, one hue: name, bar and amount per row (a meter list).
function Ranked({ rows, testid }: { rows: Insights["out"]; testid: string }) {
  const max = Math.max(...rows.map((r) => r.kobo), 1);
  return (
    <ul className="m-0 mt-4 grid list-none gap-3 p-0" data-testid={testid}>
      {rows.map((r) => (
        <li key={r.key} className="grid grid-cols-[minmax(7rem,10rem)_1fr_auto] items-center gap-3 max-sm:grid-cols-[1fr_auto]" data-key={r.key}>
          <span className="text-[15px]">{r.label}</span>
          <svg className="block h-3 w-full max-sm:col-span-2 max-sm:row-start-2" aria-hidden="true" preserveAspectRatio="none" viewBox="0 0 100 12">
            {/* Square at the baseline, 4px-like rounded end; an attribute width keeps the strict style policy. */}
            <rect x={0} y={0} width={Math.max((r.kobo / max) * 100, 1.5)} height={12} rx={2} className="fill-chart" />
          </svg>
          <span className="amount text-[15px] font-semibold">{formatKobo(r.kobo)}</span>
        </li>
      ))}
    </ul>
  );
}

// One column per day, one hue, square at the baseline and rounded at the top. Hover or focus a day for
// its amount; the table below carries every value without hovering.
function DayColumns({ days }: { days: Insights["days"] }) {
  const [active, setActive] = useState<number | null>(null);
  const max = Math.max(...days.map((d) => d.outKobo), 0);
  const top = niceTop(max);
  const W = 640, H = 200, left = 56, bottom = 24, plotW = W - left - 8, plotH = H - bottom - 8;
  const band = plotW / Math.max(days.length, 1);
  const bar = Math.min(24, Math.max(band - 2, 2));
  const ticks = [0, top / 2, top];
  const shown = active != null ? days[active] : null;
  return (
    <div className="mt-4">
      {max === 0 ? <p className="m-0 text-muted">No money went out on any day this month.</p> : null}
      <div className="relative">
        <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" role="img" aria-label={`Money out each day, highest ${formatKobo(max)}`} data-testid="day-chart">
          {ticks.map((t) => {
            const y = 8 + plotH - (top ? (t / top) * plotH : 0);
            return (
              <g key={t}>
                <line x1={left} x2={W - 8} y1={y} y2={y} className="stroke-line" strokeWidth={1} />
                <text x={left - 8} y={y + 4} textAnchor="end" className="fill-muted text-[11px]">{axis(t)}</text>
              </g>
            );
          })}
          {days.map((d, i) => {
            const h = top ? (d.outKobo / top) * plotH : 0;
            const x = left + i * band + (band - bar) / 2;
            const y = 8 + plotH - h;
            const label = `${dayName(d.date)}: ${formatKobo(d.outKobo)} out`;
            return (
              <g key={d.date}>
                {h > 0 ? (
                  <path d={column(x, y, bar, h)} className={active === i ? "fill-ink" : "fill-chart"} />
                ) : null}
                <rect
                  x={left + i * band}
                  y={8}
                  width={band}
                  height={plotH}
                  fill="transparent"
                  tabIndex={0}
                  role="img"
                  aria-label={label}
                  onPointerEnter={() => setActive(i)}
                  onPointerLeave={() => setActive(null)}
                  onFocus={() => setActive(i)}
                  onBlur={() => setActive(null)}
                  className="outline-none focus-visible:stroke-focus focus-visible:[stroke-width:2]"
                />
                {(i === 0 || i === days.length - 1 || (i + 1) % 7 === 0) ? (
                  <text x={left + i * band + band / 2} y={H - 6} textAnchor="middle" className="fill-muted text-[11px]">{Number(d.date.slice(8))}</text>
                ) : null}
              </g>
            );
          })}
        </svg>
        <p className={shown ? "m-0 mt-2 text-sm" : "m-0 mt-2 text-sm text-muted"} aria-live="polite" data-testid="day-readout">
          {shown ? <><strong className="amount">{formatKobo(shown.outKobo)}</strong> out on {dayName(shown.date)}</> : "Point at or tab to a day to see its amount."}
        </p>
      </div>
      <details className="mt-3">
        <summary className="cursor-pointer text-sm font-semibold">Show as a table</summary>
        <table className="mt-2 w-full text-sm" data-testid="day-table">
          <thead>
            <tr><th className="text-left font-semibold">Day</th><th className="text-right font-semibold">In</th><th className="text-right font-semibold">Out</th></tr>
          </thead>
          <tbody>
            {days.filter((d) => d.inKobo || d.outKobo).map((d) => (
              <tr key={d.date} className="border-t border-line"><td>{dayName(d.date)}</td><td className="amount text-right">{formatKobo(d.inKobo)}</td><td className="amount text-right">{formatKobo(d.outKobo)}</td></tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}

function column(x: number, y: number, w: number, h: number): string {
  const r = Math.min(4, w / 2, h);
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}

function niceTop(max: number) {
  if (max <= 0) return 0;
  const naira = max / 100;
  const step = 10 ** Math.floor(Math.log10(naira));
  const top = [1, 2, 2.5, 5, 10].map((m) => m * step).find((v) => v >= naira) ?? 10 * step;
  return top * 100;
}

function axis(kobo: number): ReactNode {
  const n = kobo / 100;
  if (n >= 1_000_000) return `₦${n / 1_000_000}M`;
  if (n >= 10_000) return `₦${n / 1000}K`;
  return `₦${n.toLocaleString("en-NG")}`;
}

function dayName(date: string) {
  const [y, m, d] = parts(date);
  return new Intl.DateTimeFormat("en-NG", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(Date.UTC(y, m - 1, d));
}
