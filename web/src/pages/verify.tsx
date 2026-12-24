import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/Button";
import { Camera, type CameraHandle } from "@/components/Camera";
import { Icon } from "@/components/Icon";
import { Status } from "@/components/Status";
import { VerifyTyped } from "@/components/VerifyTyped";
import { call, explain, type Fixture, type Limits, type Me, type Result, type Verification, type VerifyDecision, type VerifyHistory } from "@/lib/api";
import { formatDateTime, formatKobo } from "@/lib/money";
import { useSession } from "@/lib/useSession";
import { useStatus } from "@/lib/useStatus";

type Tier = Limits["tier"];
const order: Tier[] = ["UNVERIFIED", "TIER_1", "TIER_2", "TIER_3"];
const tierNames: Record<Tier, string> = { UNVERIFIED: "Unverified", TIER_1: "Tier 1 · Basic", TIER_2: "Tier 2 · Plus", TIER_3: "Tier 3 · Enhanced" };
const short: Record<Tier, string> = { UNVERIFIED: "Joined", TIER_1: "Tier 1", TIER_2: "Tier 2", TIER_3: "Tier 3" };

// The same words as the current pages. Figures are the documented Verify policy (docs/KYC.md).
const nextCopy: Record<string, [string, string]> = {
  TIER_1: ["Finish setup to start sending", "Complete a simulated identity check with fictional practice details or a sample identity. No real ID, BVN or NIN is used or stored. You can already receive money."],
  TIER_2: ["Upgrade to Tier 2 · Plus", "Raise your limits to ₦100,000 per payment and ₦200,000 per day. Use a practice ID code or a sample, then take a picture with your camera, which stays on this device, or use a sample portrait. This is a simulated check and no face matching takes place."],
  TIER_3: ["Upgrade to Tier 3 · Enhanced", "Raise your limits to ₦500,000 per payment and ₦1,000,000 per day. Use a fictional address and a practice bill, typed or from the samples. A reviewer checks it, usually within minutes, and your Tier 2 limits apply until then. Everything here is simulated."],
};
const legends: Record<string, string> = { IDENTITY: "Choose a sample identity", SELFIE: "Choose how to do the selfie step", ADDRESS: "Choose a fictional address", BILL: "Choose a sample bill" };
const kinds = ["IDENTITY", "SELFIE", "ADDRESS", "BILL"] as const;
const reasonText: Record<string, string> = {
  NAME_MISMATCH: "the sample name does not match your profile",
  DOCUMENT_EXPIRED: "the document has expired (simulated)",
  POOR_QUALITY: "the selfie is too dark (simulated)",
  STALE_DOCUMENT: "the bill is more than three months old (simulated)",
  ADDRESS_MISMATCH: "the bill is for a different address",
  STALE_APPLICATION: "your tier changed while it was waiting",
};
const historyWords: Record<string, string> = { CREATED: "Account created", SUBMITTED: "Submitted", IN_REVIEW: "In review (simulated)", APPROVED: "Approved", REJECTED: "Not approved" };
const CAMERA = "DEMO-SELFIE-00";
const typedHint: Record<Tier, string> = {
  UNVERIFIED: "",
  TIER_1: "An invented alias like Demo-Amara and a practice NIN code like ZK-NIN-4826.",
  TIER_2: "A practice ID code like ZK-ID-3159, then your camera or a sample portrait.",
  TIER_3: "An address like Unit 14, Demo Crescent, a bill type and a code like ZK-BILL-8041.",
};

export default function Verify() {
  const status = useStatus();
  const [verification, setVerification] = useState<Verification | null>(null);
  const [limits, setLimits] = useState<Limits | null>(null);
  const [history, setHistory] = useState<VerifyHistory["items"] | null>(null);
  const [choice, setChoice] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  // Story v2: the chosen path for this tier, explicit every time. Typed drafts live inside VerifyTyped.
  const [path, setPath] = useState<"typed" | "sample" | null>(null);
  const camera = useRef<CameraHandle>(null);

  const load = useCallback(async (_me: Me, isCurrent: () => boolean) => {
    const [v, l, h] = await Promise.all([call<Verification>("verification"), call<Limits>("limits"), call<VerifyHistory>("verification/history")]);
    if (!isCurrent()) return;
    if (v.status === 200) setVerification(v.data);
    if (l.status === 200) setLimits(l.data);
    if (h.status === 200 && h.data) setHistory(h.data.items);
  }, []);
  const session = useSession(load);

  const fixtures = useMemo(() => verification?.fixtures ?? [], [verification]);
  const signature = (verification?.nextTier ?? "") + fixtures.map((f) => f.code).join();

  // A sample is the default for every step. The camera is used only after an explicit choice.
  useEffect(() => {
    const preferred: Record<string, string> = {};
    for (const kind of kinds) {
      const options = fixtures.filter((f) => f.kind === kind).sort((a, b) => a.code.localeCompare(b.code));
      const pick = options.find((f) => f.code !== CAMERA) ?? options[0];
      if (pick) preferred[kind] = pick.code;
    }
    setChoice(preferred);
    setPath(null);
    camera.current?.erase();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature]);

  // While a Tier 3 application waits, check again every few seconds for up to three minutes.
  const waiting = verification?.openApplication === "IN_REVIEW";
  useEffect(() => {
    if (!waiting) return;
    const started = Date.now();
    const timer = setInterval(async () => {
      if (Date.now() - started > 180_000) return clearInterval(timer);
      const result = await call<Verification>("verification").catch(() => null);
      if (result?.status === 200 && result.data && result.data.openApplication !== "IN_REVIEW") {
        clearInterval(timer);
        await session.refresh();
      }
    }, 4000);
    return () => clearInterval(timer);
  }, [waiting, session]);

  function chooseSample(message: string) {
    camera.current?.erase();
    const sample = fixtures.find((f) => f.kind === "SELFIE" && f.code !== CAMERA);
    if (sample) setChoice((c) => ({ ...c, SELFIE: sample.code }));
    if (message) status.say(message, "info");
  }

  async function dismiss(id: string) {
    await call(`verification/notices/${id}/read`, { method: "POST", csrf: session.csrf.current }).catch(() => null);
    await session.refresh();
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next = verification?.nextTier;
    if (!next || busy) return;
    let fixture: string | undefined;
    let extraFixture: string | undefined;
    if (next === "TIER_1") fixture = choice.IDENTITY;
    if (next === "TIER_2") {
      fixture = choice.SELFIE;
      if (fixture === CAMERA && !camera.current?.captured) {
        status.say("Start the camera and take a picture first, or choose a sample selfie.");
        return;
      }
    }
    if (next === "TIER_3") {
      fixture = choice.ADDRESS;
      extraFixture = choice.BILL;
    }
    if (!fixture || (next === "TIER_3" && !extraFixture)) {
      status.say("Please choose an option for each step.");
      return;
    }
    // Only the step's code is sent. The picture, if any, is erased now.
    camera.current?.erase();
    setBusy(true);
    try {
      const body: Record<string, string> = { requestId: crypto.randomUUID(), targetTier: next, fixture };
      if (extraFixture) body.extraFixture = extraFixture;
      const result = await call<VerifyDecision>("verification-applications", { method: "POST", csrf: session.csrf.current, body }).catch(() => null);
      if (result?.status === 401) return session.ended();
      await decided(result, next as Tier, false);
    } finally {
      setBusy(false);
    }
  }

  /** One handler for both paths. The server decided; this only explains it and refreshes. */
  async function decided(result: Result<VerifyDecision> | null, next: Tier, practised: boolean) {
    {
      if (!result || result.status !== 200 || !result.data) {
        status.say(explain(result, "The simulated check could not run. Please try again."));
        return;
      }
      const { outcome, reason } = result.data;
      if (outcome === "IN_REVIEW") status.say("Submitted. A reviewer will decide shortly. You keep your current limits until then.", "ok");
      else if (outcome === "APPROVED") status.say(`Simulated check approved. You are now ${tierNames[next as Tier]}.`, "ok");
      else if (outcome === "REJECTED")
        status.say(`Simulated check not approved: ${reasonText[reason ?? ""] ?? "please try another option"}. ${practised ? "You chose a practice failure case. " : ""}Your limits have not changed. Choose an option and try again.`);
      // An instant decision was just shown here, so its notice is already seen (as the current pages do).
      if (outcome === "APPROVED" || outcome === "REJECTED") {
        const fresh = await call<Verification>("verification").catch(() => null);
        for (const n of fresh?.data?.notices ?? []) {
          await call(`verification/notices/${n.id}/read`, { method: "POST", csrf: session.csrf.current }).catch(() => null);
        }
      }
      setPath(null);
      await session.refresh();
    }
  }

  const tier = verification?.tier ?? "UNVERIFIED";
  const next = verification?.nextTier ?? null;

  return (
    <AppShell session={session} current="verify" title="Verification">
      <div className="animate-rise">
        <h1 className="m-0 text-[clamp(30px,4vw,42px)] font-extrabold">Verification</h1>
        <p className="m-0 mt-2 text-lg text-muted">Higher tiers raise how much you can send. Every step uses fictional practice details or samples, never real documents.</p>
      </div>

      {!verification ? (
        <p className="m-0 h-40 animate-shimmer rounded-[var(--radius-panel)] bg-soft" aria-label="Loading" />
      ) : (
        <>
          <section aria-labelledby="tier-title" className="rounded-[var(--radius-panel)] border border-line bg-card p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 id="tier-title" className="m-0 text-xl">
                Your tier
              </h2>
              <span className="rounded-full bg-soft px-3 py-1 text-sm font-semibold" data-testid="tier">
                {tierNames[tier]}
              </span>
            </div>
            <ol className="m-0 mt-5 grid list-none grid-cols-4 gap-2 p-0" aria-label="Verification progress">
              {order.map((t, i) => {
                const done = i <= order.indexOf(tier);
                return (
                  <li key={t} aria-current={t === tier ? "step" : undefined} className="grid gap-2">
                    <span className={`h-2 rounded-full ${done ? "bg-leaf" : "bg-soft"}`} />
                    <span className={`text-sm ${t === tier ? "font-bold text-ink" : done ? "text-ink" : "text-muted"}`}>
                      {done ? <span className="sr-only">Done: </span> : null}
                      {short[t]}
                    </span>
                  </li>
                );
              })}
            </ol>
            {limits ? (
              <dl className="m-0 mt-5 grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
                <div>
                  <dt className="text-muted">Per payment</dt>
                  <dd className="amount m-0 font-semibold" data-testid="per-payment">
                    {formatKobo(limits.perPaymentKobo)}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted">Per day</dt>
                  <dd className="amount m-0 font-semibold">{formatKobo(limits.dailyKobo)}</dd>
                </div>
                <div>
                  <dt className="text-muted">Left today</dt>
                  <dd className="amount m-0 font-semibold">{formatKobo(limits.remainingKobo)}</dd>
                </div>
              </dl>
            ) : null}
          </section>

          {verification.notices?.length ? (
            <ul className="m-0 grid list-none gap-3 p-0" data-testid="notices">
              {verification.notices.map((n) => (
                <li key={n.id} role="status" className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-4 ${n.outcome === "APPROVED" ? "border-leaf bg-soft" : "border-warning/40 bg-card"}`}>
                  <span className="font-semibold">
                    {n.outcome === "APPROVED"
                      ? `Simulated check approved. You are now ${tierNames[n.tier]}.`
                      : `Simulated check not approved: ${reasonText[n.reason ?? ""] ?? "please try another sample"}.`}
                  </span>
                  <Button size="sm" variant="outline" onClick={() => dismiss(n.id)}>
                    Dismiss
                  </Button>
                </li>
              ))}
            </ul>
          ) : null}

          <Status ref={status.ref} message={status.message} tone={status.tone} />

          {waiting ? (
            <section className="flex items-start gap-4 rounded-[var(--radius-panel)] border border-line bg-card p-6" data-testid="waiting">
              <span className="grid size-11 shrink-0 animate-shimmer place-items-center rounded-full bg-soft text-emerald">
                <Icon name="shield" />
              </span>
              <div>
                <h2 className="m-0 text-xl">Waiting for a reviewer (simulated)</h2>
                <p className="m-0 mt-1 text-muted">You keep your current limits until it is decided. This page updates by itself.</p>
              </div>
            </section>
          ) : !next ? (
            <section className="rounded-[var(--radius-panel)] border border-line bg-card p-6" data-testid="complete">
              <h2 className="m-0 text-xl">Highest tier reached</h2>
              <p className="m-0 mt-1 text-muted">You are Tier 3 · Enhanced. All verification steps are complete.</p>
            </section>
          ) : (
            <section aria-labelledby="next-title" className="rounded-[var(--radius-panel)] border border-line bg-card p-6 sm:p-8">
              <h2 id="next-title" className="m-0 text-2xl" data-testid="next-title">
                {nextCopy[next]?.[0]}
              </h2>
              <p className="m-0 mt-2 max-w-[62ch] text-muted">{nextCopy[next]?.[1]}</p>
              <p className="m-0 mt-4 rounded-2xl border border-warning/50 bg-card p-4 font-semibold" data-testid="practice-warning">
                Practice details only. Never use your real NIN or documents.
              </p>
              {path === null ? (
                <fieldset className="m-0 mt-6 grid gap-3 border-0 p-0 sm:grid-cols-2" data-testid="path-choice">
                  <legend className="mb-2 p-0 text-[15px] font-semibold">How do you want to complete {short[next as Tier]}?</legend>
                  <button type="button" onClick={() => setPath("typed")} className="rounded-2xl border border-line bg-card p-4 text-left hover:border-brand" data-testid="path-typed">
                    <span className="block font-semibold">Enter fictional details</span>
                    <span className="mt-1 block text-sm text-muted">{typedHint[next as Tier]}</span>
                  </button>
                  <button type="button" onClick={() => setPath("sample")} className="rounded-2xl border border-line bg-card p-4 text-left hover:border-brand" data-testid="path-sample">
                    <span className="block font-semibold">Use a sample</span>
                    <span className="mt-1 block text-sm text-muted">Pick one of the ready-made samples, including ones that are meant to fail.</span>
                  </button>
                </fieldset>
              ) : path === "typed" ? (
                <VerifyTyped
                  tier={next as "TIER_1" | "TIER_2" | "TIER_3"}
                  csrf={() => session.csrf.current}
                  onDecision={(result, practised) => decided(result, next as Tier, practised)}
                  onBack={() => setPath(null)}
                  onEnded={() => session.ended()}
                />
              ) : (
              <form method="post" onSubmit={submit} noValidate className="mt-6 grid gap-6">
                {kinds
                  .filter((kind) => fixtures.some((f) => f.kind === kind))
                  .map((kind) => (
                    <fieldset key={kind} className="m-0 grid gap-2 border-0 p-0">
                      <legend className="mb-2 p-0 text-[15px] font-semibold">{legends[kind]}</legend>
                      {fixtures
                        .filter((f) => f.kind === kind)
                        .sort((a, b) => a.code.localeCompare(b.code))
                        .map((f) => (
                          <Option key={f.code} fixture={f} checked={choice[kind] === f.code} onChange={() => setChoice((c) => ({ ...c, [kind]: f.code }))} />
                        ))}
                      {kind === "SELFIE" && choice.SELFIE === CAMERA ? <Camera handle={camera} onUnavailable={chooseSample} /> : null}
                    </fieldset>
                  ))}
                <p className="m-0 text-sm text-muted">Simulated check: sample details only. Nothing here is a real identity check.</p>
                <div className="flex flex-wrap gap-2">
                  <Button type="submit" disabled={busy} data-testid="verify-submit">
                    {busy ? "Checking…" : next === "TIER_3" ? "Submit for review" : "Run the simulated check"}
                  </Button>
                  <Button variant="outline" disabled={busy} onClick={() => { camera.current?.erase(); setPath(null); }}>Back</Button>
                </div>
              </form>
              )}
            </section>
          )}

          <section aria-labelledby="history-title" className="rounded-[var(--radius-panel)] border border-line bg-card p-6">
            <h2 id="history-title" className="m-0 text-xl">
              History
            </h2>
            {!history ? null : (
              <ol className="m-0 mt-3 list-none p-0" data-testid="history">
                {history.map((h, i) => (
                  <li key={i} className="border-t border-line py-3 text-[15px] first:border-t-0">
                    <span className="font-semibold">{historyWords[h.kind] ?? h.kind}</span>
                    {h.toTier && h.kind !== "CREATED" ? <> for {tierNames[h.toTier as Tier] ?? h.toTier}</> : null}
                    <span className="block text-sm text-muted">
                      {formatDateTime(h.at)}
                      {h.fixture ? ` · ${h.fixture}` : ""}
                      {h.extraFixture ? ` · ${h.extraFixture}` : ""}
                      {h.reason ? ` · ${reasonText[h.reason] ?? h.reason}` : ""}
                    </span>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </>
      )}
    </AppShell>
  );
}

function Option({ fixture, checked, onChange }: { fixture: Fixture; checked: boolean; onChange: () => void }) {
  const camera = fixture.code === CAMERA;
  return (
    <label className={`flex min-h-12 cursor-pointer items-start gap-3 rounded-2xl border p-4 transition ${checked ? "border-brand bg-soft" : "border-line bg-card hover:border-muted"}`}>
      <input type="radio" name={`kind-${fixture.kind}`} value={fixture.code} checked={checked} onChange={onChange} className="mt-1 size-5 shrink-0 accent-[var(--zk-emerald)]" />
      <span className="min-w-0">
        <span className="block font-semibold">{camera ? "Use my camera · nothing leaves this device" : fixture.label}</span>
        {fixture.kind === "BILL" ? (
          <span className="mt-2 block rounded-xl border border-dashed border-warning/50 bg-white p-3 text-sm text-[#082F29]">
            <b className="block text-xs uppercase tracking-[0.12em] text-warning">Sample · not a real bill</b>
            ZubeKobo Power (fictional) · watermarked sample
          </span>
        ) : null}
      </span>
    </label>
  );
}
