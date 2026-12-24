import { formatWhole } from "@/lib/money";
import { availableAt, momentAt, moments } from "@/lib/story";

/**
 * "One payday. Four decisions." Five selectable moments, independent of Try demo and of any live money
 * route. The list below the panel is the readable static fallback: every moment and its balance.
 */
export function Story({ moment, onSelect }: { moment: number; onSelect: (i: number) => void }) {
  const current = momentAt(moment);
  return (
    <section id="story" aria-labelledby="story-title" className="scroll-mt-4 bg-emerald text-white">
      <div className="mx-auto grid w-full max-w-[1190px] items-start gap-8 px-[5%] py-14 md:grid-cols-[1fr_1fr] md:gap-[5%] md:py-20">
        <div>
          <p className="m-0 mb-4 text-[13px] font-bold uppercase tracking-[0.13em] text-lime">Follow the money</p>
          <h2 id="story-title" className="m-0 text-[clamp(34px,4.2vw,58px)]">
            One payday. <span className="text-lime">Four decisions.</span>
          </h2>
          <p className="mt-5 max-w-[46ch] text-lg text-mist">
            Start with {formatWhole(availableAt(0))} of fictional money. Pick a moment to see how each decision changes what you can spend.
          </p>
          <div role="group" aria-label="Moments of the payday" className="mt-6 flex flex-wrap gap-2">
            {moments.map((m, i) => (
              <button
                key={m.label}
                type="button"
                aria-pressed={moment === i}
                onClick={() => onSelect(i)}
                className={`min-h-11 rounded-full border px-4 text-[15px] font-semibold transition ${
                  moment === i ? "border-lime bg-lime text-[#082F29]" : "border-[#71948D] text-white hover:bg-white/10"
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>
        <div className="rounded-[var(--radius-panel)] bg-[#E3F5DC] p-6 text-[#082F29] sm:p-8">
          <div aria-live="polite" aria-atomic="true">
            <p className="m-0 text-[13px] font-bold uppercase tracking-[0.12em] text-[#31564B]">Available now</p>
            <p className="amount m-0 font-body text-[clamp(34px,4vw,44px)] font-bold tracking-[-0.03em]" data-testid="story-available">
              {formatWhole(availableAt(moment))}
            </p>
            <p className="m-0 mt-1 text-[15px] font-semibold text-[#31564B]" data-testid="story-held">
              {current.heldKobo > 0 ? <>Held for review: <span className="amount">{formatWhole(current.heldKobo)}</span> (reserved, not spent)</> : "Nothing held for review"}
            </p>
            <h3 className="m-0 mt-5 text-2xl" data-testid="story-moment">{current.title}</h3>
            <p className="m-0 mt-2 min-h-[4.5em] text-[#31564B]">{current.text}</p>
          </div>
          <details className="mt-4 border-t border-[#B6CAC4] pt-3">
            <summary className="min-h-11 cursor-pointer py-2 font-semibold">All five moments</summary>
            <ol className="m-0 mt-2 grid gap-1 pl-5 text-[15px]" data-testid="story-all">
              {moments.map((m, i) => (
                <li key={m.label}>
                  {m.title}: <span className="amount font-semibold">{formatWhole(availableAt(i))}</span> available
                  {m.heldKobo > 0 ? <>, <span className="amount">{formatWhole(m.heldKobo)}</span> held</> : null}
                </li>
              ))}
            </ol>
          </details>
        </div>
      </div>
    </section>
  );
}
