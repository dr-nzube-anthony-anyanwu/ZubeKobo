import { useSignedIn } from "@/lib/useSignedIn";
import { buttonClass } from "@/components/Button";
import { AccountActions } from "@/components/SiteHeader";

const faq = [
  { id: "faq-funds", q: "Can I send real money?", a: "No. ZubeKobo uses fictional funds only. Account numbers work only inside this simulation, and no real bank is connected." },
  { id: "faq-holds", q: "Is a held transfer a debit?", a: "No. The amount is reserved while a review is pending: it leaves what you can spend, but the recipient has not been paid. Cancel a pending hold and the money is available again. If staff reject it, the reservation is released." },
  { id: "faq-limits", q: "Why did my limit change?", a: "Limits follow your verification tier, per payment and per Lagos day. They rise only after an approved upgrade. A pending or rejected application keeps your current limits." },
  { id: "faq-camera", q: "What happens to camera frames and practice details?", a: "The optional camera step runs in your browser. The picture stays on your device, is never uploaded and is cleared after the step. Typed practice details are checked for their format, turned into a fixed practice code and not stored. Never enter a real ID, NIN or bill." },
];

/** The closing call to action, common questions and the optional technical note. */
export function Finish() {
  const signedIn = useSignedIn();
  return (
    <>
      <section aria-labelledby="close-title" className="bg-lime">
        <div className="mx-auto flex w-full max-w-[1190px] flex-wrap items-center justify-between gap-6 px-[5%] py-12 text-[#082F29]">
          <h2 id="close-title" className="m-0 max-w-[16ch] text-[clamp(30px,3.8vw,50px)]">Ready to plan your next payday?</h2>
          <div className="flex flex-wrap items-center gap-2">
            <AccountActions signedIn={signedIn} size="md" />
            <a href="/wallet.html" className={buttonClass("ghost", "md", "text-[#082F29] underline")}>Try demo</a>
          </div>
        </div>
      </section>
      <section id="faq" aria-labelledby="faq-title" className="mx-auto w-full max-w-[1190px] scroll-mt-4 px-[5%] py-14">
        <h2 id="faq-title" className="m-0 text-[clamp(30px,3.6vw,46px)]">Good to know</h2>
        <div className="mt-4 max-w-[760px]">
          {faq.map((f) => (
            <details key={f.id} id={f.id} className="scroll-mt-4 border-b border-line py-2">
              <summary className="flex min-h-11 cursor-pointer items-center font-semibold">{f.q}</summary>
              <p className="m-0 pb-3 text-muted">{f.a}</p>
            </details>
          ))}
          <details id="how-it-works" className="border-b border-line py-2">
            <summary className="flex min-h-11 cursor-pointer items-center font-semibold">How it works</summary>
            <p className="m-0 pb-3 text-muted">
              A Java service keeps the ledger and is the only part that moves money. Electricity bills go through a separate Go simulator. A Python
              service scores transfers for Shield, and explanations and monthly summaries are worded through OpenRouter with a strict spending
              cap and a plain fallback. Staff review happens in ZubeKobo Command, a private system with its own sign-in.
            </p>
          </details>
        </div>
      </section>
    </>
  );
}
