import { useState } from "react";
import { formatWhole } from "@/lib/money";
import { derived, payday } from "@/lib/sample";

type View = "available" | "saved" | "spent";

const views: Record<View, { button: string; title: string; kobo: number; detail: string }> = {
  available: {
    button: "Available",
    title: "Available to spend",
    kobo: derived.availableKobo,
    detail: "This is what you can use today without touching your laptop savings.",
  },
  saved: {
    button: "Saved",
    title: "Saved for your laptop",
    kobo: payday.savedKobo,
    detail: `You’re ${derived.goalPercent}% of the way there. Another ${formatWhole(derived.toGoKobo)} reaches your target.`,
  },
  spent: {
    button: "Spent",
    title: "Spent on electricity",
    kobo: payday.electricityKobo,
    detail: `Your wallet and savings still add up to ${formatWhole(derived.stillYoursKobo)}.`,
  },
};

const order: View[] = ["available", "saved", "spent"];

// The bar mirrors the example: 75 + 20 + 5 = 100 parts of the opening ₦100,000.
const segments: { view: View; className: string }[] = [
  { view: "available", className: "bg-emerald" },
  { view: "saved", className: "bg-leaf" },
  { view: "spent", className: "bg-warning" },
];

export function PaydayStory() {
  const [view, setView] = useState<View>("available");
  const current = views[view];
  return (
    <section id="story" aria-labelledby="story-title" className="grid scroll-mt-6 items-center gap-8 border-t border-line py-12 md:grid-cols-[1.1fr_1fr] md:gap-[5%] md:py-16">
      <div>
        <p className="m-0 mb-4 text-[13px] font-bold uppercase tracking-[0.13em] text-muted">One payday in Abuja</p>
        <h2 id="story-title" className="m-0 text-[clamp(32px,4.1vw,56px)]">
          {formatWhole(derived.leftWalletKobo)} left your wallet. How much did you spend?
        </h2>
        <p className="mt-5 max-w-[45ch] text-muted">
          It’s Friday. The meter is running low, and you’ve promised yourself you’ll start saving for a laptop. By
          evening, your balance has gone from {formatWhole(payday.openingKobo)} to {formatWhole(derived.availableKobo)}.
        </p>
        <p className="max-w-[45ch] text-muted">
          <strong className="text-ink">Only {formatWhole(payday.electricityKobo)} went on electricity.</strong> The other{" "}
          {formatWhole(payday.savedKobo)} is still yours. You’re already {derived.goalPercent}% of the way to your goal.
        </p>
      </div>
      <div className="rounded-[var(--radius-panel)] bg-soft p-6 sm:p-8">
        <div aria-live="polite" aria-atomic="true">
          <p className="m-0 text-sm font-semibold text-muted" data-testid="story-title">
            {current.title}
          </p>
          <p key={view} className="amount m-0 animate-rise font-body text-[38px] font-bold tracking-[-0.03em]" data-testid="story-sum">
            {formatWhole(current.kobo)}
          </p>
          <p className="m-0 mt-1 min-h-[3em] text-[15px] text-muted" data-testid="story-detail">
            {current.detail}
          </p>
        </div>
        <div className="mt-5 grid h-3 grid-cols-[75fr_20fr_5fr] gap-1 overflow-hidden rounded-full" aria-hidden="true">
          {segments.map((s) => (
            <span key={s.view} className={`${s.className} transition-opacity duration-300 ${view === s.view ? "opacity-100" : "opacity-25"}`} />
          ))}
        </div>
        <div role="group" aria-label="Show part of the payday" className="mt-5 flex flex-wrap gap-2">
          {order.map((v) => (
            <button
              key={v}
              type="button"
              aria-pressed={view === v}
              onClick={() => setView(v)}
              className={`min-h-11 rounded-full px-5 text-[15px] font-semibold transition ${
                view === v ? "bg-brand text-on-brand" : "bg-card text-ink hover:bg-white"
              }`}
            >
              {views[v].button}
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
