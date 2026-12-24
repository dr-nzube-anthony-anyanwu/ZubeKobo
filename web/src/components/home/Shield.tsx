import { formatWhole } from "@/lib/money";
import { availableAt, momentAt } from "@/lib/story";

/** ZubeKobo Shield and the Security Centre. Explains holds; never claims real fraud detection. */
export function Shield({ onShowHold }: { onShowHold: () => void }) {
  return (
    <section id="security" aria-labelledby="security-title" className="scroll-mt-4 bg-emerald text-white">
      <div className="mx-auto grid w-full max-w-[1190px] items-start gap-8 px-[5%] py-14 md:grid-cols-[1fr_1fr] md:gap-[5%] md:py-20">
        <div>
          <p className="m-0 mb-4 text-[13px] font-bold uppercase tracking-[0.13em] text-lime">ZubeKobo Shield</p>
          <h2 id="security-title" className="m-0 text-[clamp(32px,4.1vw,56px)]">A pause when something looks unusual.</h2>
          <p className="mt-5 max-w-[48ch] text-lg text-mist">
            A larger transfer to a new recipient from a new device may be reserved for a review. You see the reason, and you can cancel it
            yourself or wait for an authorized staff member to decide. While it waits, the recipient’s balance does not change. This is a
            simulation: the risk rules and model are trained on fictional data, not real fraud.
          </p>
          <dl className="m-0 mt-6 grid max-w-[420px] grid-cols-2 gap-3" aria-label="Example balances while a transfer is held">
            <div className="rounded-2xl bg-white/10 p-4">
              <dt className="text-sm text-mist">Available now</dt>
              <dd className="amount m-0 text-2xl font-bold">{formatWhole(availableAt(3))}</dd>
            </div>
            <div className="rounded-2xl bg-white/10 p-4">
              <dt className="text-sm text-mist">Held for review</dt>
              <dd className="amount m-0 text-2xl font-bold text-lime">{formatWhole(momentAt(3).heldKobo)}</dd>
            </div>
          </dl>
          <a href="#story" onClick={onShowHold} className="mt-6 inline-flex min-h-12 items-center rounded-full bg-lime px-6 font-semibold text-[#082F29] hover:brightness-105">
            See a held transfer ↑
          </a>
        </div>
        <div id="security-centre" className="scroll-mt-4 rounded-[var(--radius-panel)] bg-[#E3F5DC] p-6 text-[#082F29] sm:p-8">
          <h3 className="m-0 text-2xl">Security Centre</h3>
          <p className="m-0 mt-2 text-[#31564B]">Choose how you approve payments: your six-digit PIN, or a passkey your device unlocks with a fingerprint, face or screen lock.</p>
          <h3 className="m-0 mt-6 text-xl">Lost your phone?</h3>
          <p className="m-0 mt-2 text-[#31564B]">Sign out of other sessions and freeze outgoing payments. Money can still come in. A forgotten PIN is reset after a staff review.</p>
          <h3 className="m-0 mt-6 text-xl">Behind the scenes</h3>
          <p className="m-0 mt-2 text-[#31564B]">Authorized staff use ZubeKobo Command, a separate private system, to review held transfers, Tier 3 applications and PIN resets. Every decision is recorded.</p>
        </div>
      </div>
    </section>
  );
}
