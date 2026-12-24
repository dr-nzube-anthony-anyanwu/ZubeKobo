import { useState } from "react";
import { formatWhole } from "@/lib/money";
import { insightMonths, type InsightMonth } from "@/lib/story";

// Bar heights in quarters of the largest week (₦4,000), as fixed classes: no inline styles under the CSP.
const height: Record<number, string> = { 100_000: "h-[25%]", 150_000: "h-[37.5%]", 200_000: "h-[50%]", 250_000: "h-[62.5%]", 300_000: "h-[75%]", 400_000: "h-full" };

/**
 * A prewritten, clearly marked example: no AI call and no customer data on this page. Every bar has its
 * figure as text, and the table repeats the same numbers for screen readers and print.
 */
export function InsightsExample() {
  const [month, setMonth] = useState<InsightMonth>("December");
  const data = insightMonths[month];
  return (
    <section id="insights" aria-labelledby="insights-title" className="scroll-mt-4 bg-[#DFF2DF]">
      <div className="mx-auto grid w-full max-w-[1190px] items-start gap-8 px-[5%] py-14 md:grid-cols-[1fr_1.1fr] md:gap-[5%] md:py-20">
        <div>
          <p className="m-0 mb-4 text-[13px] font-bold uppercase tracking-[0.13em] text-muted">Monthly Insights</p>
          <h2 id="insights-title" className="m-0 text-[clamp(32px,4.1vw,56px)]">What changed since last month?</h2>
          <p className="mt-5 max-w-[46ch] text-lg text-muted">
            Compare months with the figures in front of you. AI helps put the numbers into words, and the totals stay visible without it. If AI is
            unavailable, you get a plain-language summary instead. There is no chat assistant.
          </p>
          <div role="group" aria-label="Choose a month" className="mt-5 flex flex-wrap gap-2">
            {(Object.keys(insightMonths) as InsightMonth[]).map((m) => (
              <button
                key={m}
                type="button"
                aria-pressed={month === m}
                onClick={() => setMonth(m)}
                className={`min-h-11 rounded-full px-5 text-[15px] font-semibold transition ${month === m ? "bg-brand text-on-brand" : "bg-card text-ink hover:bg-white"}`}
              >
                {m}
              </button>
            ))}
          </div>
        </div>
        <div className="rounded-[var(--radius-panel)] bg-card p-6 sm:p-8">
          <p className="m-0 text-[13px] font-bold uppercase tracking-[0.12em] text-muted">Prewritten example · not your data · no AI call</p>
          <h3 className="m-0 mt-2 text-2xl">{month} · electricity</h3>
          <div aria-hidden="true" className="mt-4 grid h-[150px] grid-cols-4 items-end gap-3">
            {data.weeks.map((kobo, i) => (
              <div key={i} className="flex h-full flex-col justify-end">
                <span className="amount mb-1 text-center text-[13px] font-semibold">{formatWhole(kobo)}</span>
                <span className={`${height[kobo]} rounded-t-lg bg-chart`} />
              </div>
            ))}
          </div>
          <div aria-hidden="true" className="mt-1 grid grid-cols-4 gap-3 text-center text-[13px] text-muted">
            {data.weeks.map((_, i) => <span key={i}>Week {i + 1}</span>)}
          </div>
          <p className="m-0 mt-4 text-[15px]" aria-live="polite" data-testid="insights-summary">{data.summary}</p>
          <table className="mt-4 w-full border-collapse text-left text-[15px]" data-testid="insights-table">
            <caption className="mb-1 text-left text-sm font-semibold text-muted">The same figures as a table</caption>
            <thead>
              <tr className="border-b border-line"><th scope="col" className="py-1 font-semibold">Week</th><th scope="col" className="py-1 text-right font-semibold">Electricity</th></tr>
            </thead>
            <tbody>
              {data.weeks.map((kobo, i) => (
                <tr key={i} className="border-b border-line/60"><th scope="row" className="py-1 font-normal">Week {i + 1}</th><td className="amount py-1 text-right">{formatWhole(kobo)}</td></tr>
              ))}
              <tr><th scope="row" className="py-1">Total</th><td className="amount py-1 text-right font-semibold">{formatWhole(data.weeks.reduce((a, b) => a + b, 0))}</td></tr>
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
