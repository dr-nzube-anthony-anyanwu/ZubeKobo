import { Mark } from "@/components/Brand";
import { Icon } from "@/components/Icon";
import { formatKobo } from "@/lib/money";
import { availableAt } from "@/lib/story";

// Bar heights as fixed classes: the CSP allows no inline styles.
const bars = ["h-[30%]", "h-[65%]", "h-[47%]", "h-[80%]", "h-[44%]", "h-[96%]", "h-[40%]", "h-[64%]", "h-[31%]", "h-[56%]"];

/**
 * The hero illustration: an example account after paying for electricity and saving, never live data.
 * Legible without scripts or motion; on very narrow screens the floating updates become a caption.
 */
export function PhoneHero() {
  const available = availableAt(2); // after electricity and savings: ₦65,000
  return (
    <figure
      className="hero-stage relative isolate m-0 grid min-h-[470px] place-items-center overflow-hidden rounded-[36px] bg-[radial-gradient(ellipse_at_85%_75%,#caff65,transparent_58%),linear-gradient(135deg,#0b634f,#079471)] px-4 py-8 sm:min-h-[560px]"
      aria-labelledby="hero-art-caption"
      data-testid="hero-art"
    >
      <div className="hero-weave absolute inset-0 -z-10 opacity-40" aria-hidden="true" />
      <div className="hero-phone w-[260px] md:max-lg:scale-[0.86] rounded-[38px] border-[7px] border-[#082F29] bg-white px-3.5 pb-5 pt-3 text-[13px] text-[#082F29] shadow-[1px_1px_#d5ebcb,3px_3px_#5d9280,6px_6px_#11392d,12px_25px_36px_#032a2b66] sm:w-[276px]" aria-hidden="true">
        <span className="mx-auto mb-4 block h-[15px] w-[72px] rounded-xl bg-[#092521]" />
        <span className="flex items-center gap-1.5 font-heading text-base font-extrabold tracking-[-0.04em] text-emerald">
          <Mark className="w-6" /> ZubeKobo
        </span>
        <span className="relative my-3 block overflow-hidden rounded-[18px] bg-[linear-gradient(120deg,#146452,#042e27)] px-3 py-4 text-white">
          <span className="block text-mist">Available now</span>
          <span className="amount block font-body text-[27px] font-bold tracking-[-0.03em]">{formatKobo(available)}</span>
          <span className="block text-mist">Tier 1 · Basic</span>
        </span>
        <span className="flex justify-between font-semibold">
          <span className="inline-flex items-center gap-1"><Icon name="send" /> Send</span>
          <span className="inline-flex items-center gap-1"><Icon name="arrowDown" /> Receive</span>
          <span className="inline-flex items-center gap-1"><Icon name="bolt" /> Bills</span>
        </span>
        <span className="mt-4 flex justify-between border-t border-line pt-2">Electricity <b className="amount">−₦10,000</b></span>
        <span className="mt-1 flex justify-between">Laptop savings <b className="amount">₦25,000</b></span>
        <span className="mt-4 block font-semibold">Monthly activity</span>
        <span className="mt-2 flex h-[72px] items-end gap-1.5">
          {bars.map((h, i) => (
            <span key={i} className={`${h} flex-1 rounded-t-md bg-leaf`} />
          ))}
        </span>
      </div>
      <span className="absolute left-[3%] top-[7%] hidden rounded-2xl bg-white px-4 py-3 text-sm text-[#082F29] shadow-[0_10px_24px_#00332244] min-[420px]:block" aria-hidden="true">
        <b className="block">✓ Electricity paid</b>Receipt ready
      </span>
      <span className="absolute bottom-[5%] right-[3%] hidden rounded-2xl bg-lime px-4 py-3 text-sm text-[#082F29] shadow-[0_10px_24px_#00332244] min-[420px]:block" aria-hidden="true">
        <b className="block">✦ AI Insights</b>25% set aside for your laptop
      </span>
      <figcaption id="hero-art-caption" className="mt-4 max-w-[34ch] rounded-2xl bg-[#063F36] px-4 py-3 text-center text-sm text-white min-[420px]:sr-only">
        Example account after paying ₦10,000 for electricity and saving ₦25,000: {formatKobo(available)} available now. Electricity paid, receipt
        ready. AI Insights: 25% set aside for your laptop.
      </figcaption>
    </figure>
  );
}
