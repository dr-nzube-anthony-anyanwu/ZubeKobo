import { useState, type FormEvent } from "react";
import { LinkButton } from "@/components/Button";
import { formatWhole } from "@/lib/money";
import { problem, type TextField } from "@/lib/practice";
import { tiers } from "@/lib/story";

type Step = { title: string; fields: { name: TextField; label: string; prefix?: string }[]; sample: Record<string, string> };

const steps: Step[] = [
  { title: "Tier 1 · Basic", fields: [{ name: "alias", label: "Fictional alias" }, { name: "practiceCode", label: "Practice NIN code" }], sample: { alias: "Demo-Amara", practiceCode: "ZK-NIN-4826" } },
  { title: "Tier 2 · Plus", fields: [{ name: "documentCode", label: "Practice ID code" }], sample: { documentCode: "ZK-ID-3159" } },
  { title: "Tier 3 · Enhanced", fields: [{ name: "unit", label: "Unit number", prefix: "Unit" }, { name: "street", label: "Street name", prefix: "Demo" }, { name: "billCode", label: "Practice bill code" }], sample: { unit: "14", street: "Crescent", billCode: "ZK-BILL-8041" } },
];

/**
 * Public practice walkthrough. Formats are checked in this page only: nothing is sent, saved or signed up,
 * and reloading clears it. The signed-in Verify page runs the real workflow.
 */
export function VerifyPractice() {
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState(0);
  const [values, setValues] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [done, setDone] = useState(false);
  const current = steps[step] ?? (steps[0] as Step);

  function reset() {
    setStep(0); setValues({}); setErrors({}); setDone(false);
  }

  function next(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const found: Record<string, string> = {};
    for (const f of current.fields) {
      const p = problem(f.name, values[f.name] ?? "");
      if (p) found[f.name] = p;
    }
    setErrors(found);
    if (Object.keys(found).length) return;
    setValues({});
    if (step === 2) setDone(true);
    else setStep(step + 1);
  }

  return (
    <section id="verify" aria-labelledby="verify-title" className="mx-auto w-full max-w-[1190px] scroll-mt-4 px-[5%] py-14 md:py-20">
      <p className="m-0 mb-4 text-[13px] font-bold uppercase tracking-[0.13em] text-muted">ZubeKobo Verify</p>
      <h2 id="verify-title" className="m-0 text-[clamp(32px,4.1vw,56px)]">Three tiers. Your choice of path.</h2>
      <p className="mt-5 max-w-[60ch] text-lg text-muted">
        At each tier, type fictional practice details or choose a ready-made sample. Higher tiers raise how much you can send. Limits are per
        payment and per Lagos day.
      </p>
      <ul className="m-0 mt-6 grid list-none gap-4 p-0 md:grid-cols-3" data-testid="tier-cards">
        {tiers.map((t) => (
          <li key={t.name} className="rounded-[20px] border border-line/60 bg-card p-6">
            <h3 className="m-0 text-xl">{t.name}</h3>
            <p className="m-0 mt-2"><span className="amount text-2xl font-bold">{formatWhole(t.perPaymentKobo)}</span> <span className="text-muted">per payment</span></p>
            <p className="m-0"><span className="amount font-semibold">{formatWhole(t.dailyKobo)}</span> <span className="text-muted">per day</span></p>
            <p className="m-0 mt-3 text-[15px] text-muted">{t.needs}</p>
          </li>
        ))}
      </ul>
      <p className="m-0 mt-5 rounded-2xl border border-warning/40 bg-card p-4 font-semibold" data-testid="practice-warning">
        Practice details only. Never use your real NIN or documents.
      </p>
      <div className="mt-5 flex flex-wrap items-center gap-3">
        <button
          type="button"
          aria-expanded={open}
          aria-controls="practice-walkthrough"
          onClick={() => { setOpen((v) => !v); reset(); }}
          className="inline-flex min-h-12 items-center rounded-full border border-line bg-card px-6 font-semibold hover:border-brand"
        >
          {open ? "Close the practice walkthrough" : "Explore verification"}
        </button>
        <span className="text-sm text-muted">A practice run in this page. Nothing is sent or saved.</span>
      </div>
      <div id="practice-walkthrough" hidden={!open} className="mt-4 max-w-[560px] rounded-[var(--radius-panel)] bg-soft p-6">
        {done ? (
          <div role="status">
            <h3 className="m-0 text-xl">Practice complete</h3>
            <p className="m-0 mt-2 text-muted">In the app, Tier 3 goes to a reviewer and your Tier 2 limits apply until a decision. Nothing here was sent or saved.</p>
            <div className="mt-4 flex flex-wrap gap-2">
              <LinkButton href="/signup" size="sm">Create account</LinkButton>
              <button type="button" onClick={reset} className="min-h-11 rounded-full border border-line bg-card px-4 font-semibold">Start again</button>
            </div>
          </div>
        ) : (
          <form method="post" onSubmit={next} noValidate autoComplete="off" aria-labelledby="practice-step">
            <h3 id="practice-step" className="m-0 text-xl">{current.title}</h3>
            {current.fields.map((f) => (
              <div key={f.name} className="mt-4">
                <label htmlFor={`practice-${f.name}`} className="block font-semibold">{f.label}</label>
                <div className="mt-1 flex items-center gap-2">
                  {f.prefix ? <span className="font-semibold text-muted">{f.prefix}</span> : null}
                  <input
                    id={`practice-${f.name}`}
                    value={values[f.name] ?? ""}
                    onChange={(e) => setValues((v) => ({ ...v, [f.name]: e.target.value }))}
                    maxLength={24}
                    spellCheck={false}
                    aria-invalid={errors[f.name] ? true : undefined}
                    aria-describedby={`practice-${f.name}-help`}
                    className="min-h-12 w-full min-w-0 rounded-[var(--radius-control)] border border-line bg-card px-3"
                  />
                </div>
                <p id={`practice-${f.name}-help`} className={`m-0 mt-1 text-sm ${errors[f.name] ? "font-semibold text-error" : "text-muted"}`}>
                  {errors[f.name] ?? `Format: ${current.sample[f.name]}`}
                </p>
              </div>
            ))}
            <div className="mt-5 flex flex-wrap gap-2">
              <button type="button" onClick={() => { setValues(current.sample); setErrors({}); }} className="min-h-11 rounded-full border border-line bg-card px-4 font-semibold">
                Use sample
              </button>
              <button type="submit" className="min-h-11 rounded-full bg-brand px-5 font-semibold text-on-brand">
                {step === 2 ? "Finish practice" : "Continue"}
              </button>
            </div>
          </form>
        )}
      </div>
    </section>
  );
}
