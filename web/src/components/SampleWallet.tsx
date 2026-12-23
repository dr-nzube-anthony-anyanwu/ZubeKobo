import { Weave } from "./Brand";
import { Icon, type IconName } from "./Icon";
import { formatDelta, formatKobo, formatWhole } from "@/lib/money";
import { derived, payday } from "@/lib/sample";

const actions: { icon: IconName; label: string }[] = [
  { icon: "send", label: "Send" },
  { icon: "bill", label: "Bills" },
  { icon: "save", label: "Save" },
  { icon: "loan", label: "Loans" },
];

/** The hero illustration: a sample wallet built from the homepage example, never live data. */
export function SampleWallet() {
  return (
    <figure className="relative isolate m-0 overflow-hidden rounded-[44px_44px_44px_8px] bg-emerald px-3.5 py-6 sm:px-8 sm:py-11">
      <Weave className="absolute -bottom-[6%] -left-[22%] -z-10 w-[150%] opacity-35" />
      <div className="mx-auto max-w-[343px] animate-rise rounded-[30px] bg-white p-[18px] text-[#082F29] shadow-[0_15px_44px_#001e1b50] sm:p-6">
        <div className="flex items-center justify-between font-bold">
          <span className="font-heading text-lg tracking-[-0.03em]">Hi, Tony</span>
          <span className="rounded-full bg-[#E4EFDF] px-2.5 py-1 text-xs font-semibold text-[#49655D]">Sample wallet</span>
        </div>
        <div className="relative my-4 overflow-hidden rounded-[17px] bg-[linear-gradient(120deg,#146452,#042e27)] px-4 pb-11 pt-5 text-white">
          <Weave className="absolute left-0 top-[58%] w-full opacity-50" />
          <span className="relative text-sm text-mist">Available balance</span>
          <strong className="amount relative block font-body text-[clamp(26px,3vw,33px)] font-bold tracking-[-0.035em]">
            {formatKobo(derived.availableKobo)}
          </strong>
        </div>
        <ul className="m-0 grid list-none grid-cols-4 gap-2 p-0 text-center text-xs font-semibold" aria-label="Wallet actions in the sample">
          {actions.map((a) => (
            <li key={a.label} className="grid justify-items-center gap-1">
              <span className="grid size-11 place-items-center rounded-2xl bg-[#EEF4E8] text-[#063F36]">
                <Icon name={a.icon} />
              </span>
              {a.label}
            </li>
          ))}
        </ul>
        <div className="mt-4 rounded-2xl border border-[#D4E1D9] p-3.5">
          <div className="flex items-center gap-3">
            <span className="grid size-10 place-items-center rounded-xl bg-[#EEF4E8] text-[#063F36]">
              <Icon name="laptop" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="m-0 font-bold">New laptop</p>
              <p className="m-0 text-sm text-[#49655D]">
                <span className="amount">{formatWhole(payday.savedKobo)}</span> of{" "}
                <span className="amount">{formatWhole(payday.targetKobo)}</span>
              </p>
            </div>
            <span className="text-sm font-bold">{derived.goalPercent}%</span>
          </div>
          <progress className="goal mt-3 block" max={payday.targetKobo} value={payday.savedKobo} aria-label="Laptop goal progress in the sample" />
        </div>
        <div className="mt-3 flex items-center justify-between gap-3 rounded-2xl border border-[#D4E1D9] px-3.5 py-3 text-sm">
          <span className="flex items-center gap-2 font-semibold">
            <Icon name="bolt" className="size-5 text-[#063F36]" /> Electricity
          </span>
          <strong className="amount">{formatDelta(-payday.electricityKobo)}</strong>
        </div>
      </div>
      <figcaption className="sr-only">
        A sample wallet with {formatKobo(derived.availableKobo)} available and a laptop goal {derived.goalPercent}% funded.
        Illustrative figures only.
      </figcaption>
    </figure>
  );
}
