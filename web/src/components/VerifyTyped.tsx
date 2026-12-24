import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/Button";
import { Camera, type CameraHandle } from "@/components/Camera";
import { call, type Result, type VerifyDecision } from "@/lib/api";
import { documentTypes, mask, portraits, problem, proofTypes, simulatesFailure, type TextField } from "@/lib/practice";

type Tier = "TIER_1" | "TIER_2" | "TIER_3";
type Draft = Record<string, string>;

const textFields: Record<Tier, { name: TextField; label: string; prefix?: string; inputMode?: "numeric" }[]> = {
  TIER_1: [{ name: "alias", label: "Fictional alias" }, { name: "practiceCode", label: "Practice NIN code" }],
  TIER_2: [{ name: "documentCode", label: "Practice ID code" }],
  TIER_3: [{ name: "unit", label: "Unit number", prefix: "Unit", inputMode: "numeric" }, { name: "street", label: "Street name", prefix: "Demo" }, { name: "billCode", label: "Practice bill code" }],
};
const formats: Record<string, string> = { alias: "Demo-Amara", practiceCode: "ZK-NIN-4826", documentCode: "ZK-ID-3159", unit: "14", street: "Crescent", billCode: "ZK-BILL-8041" };

/** The fields the server expects for each tier, exactly (VerifyService.TYPED_FIELDS). */
function practiceBody(tier: Tier, d: Draft): Record<string, string> {
  if (tier === "TIER_1") return { alias: d.alias ?? "", practiceCode: d.practiceCode ?? "" };
  if (tier === "TIER_2") return { documentType: d.documentType ?? "", documentCode: d.documentCode ?? "", selfie: d.selfie ?? "" };
  return { unit: d.unit ?? "", street: d.street ?? "", proofType: d.proofType ?? "", billCode: d.billCode ?? "" };
}

/**
 * Story v2: typed fictional details for the next tier. The values live only in this component's memory:
 * they are never put in the URL, storage or logs, are masked on the review step and are discarded after
 * submitting, on Back and when this step closes. The server checks the formats again and decides.
 */
export function VerifyTyped({
  tier,
  csrf,
  onDecision,
  onBack,
  onEnded,
}: {
  tier: Tier;
  csrf: () => string | null;
  onDecision: (result: Result<VerifyDecision> | null, failurePractised: boolean) => Promise<void>;
  onBack: () => void;
  onEnded: () => void;
}) {
  const [draft, setDraft] = useState<Draft>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [reviewing, setReviewing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const camera = useRef<CameraHandle>(null);
  // One request key per reviewed draft, so a retry after a lost reply cannot open a second case.
  const requestKey = useRef<string | null>(null);
  const reviewHeading = useRef<HTMLHeadingElement>(null);

  // Leaving this step discards everything typed.
  useEffect(() => () => { setDraft({}); camera.current?.erase(); }, []);
  useEffect(() => { if (reviewing) reviewHeading.current?.focus(); }, [reviewing]);

  const set = (name: string, value: string) => {
    setDraft((d) => ({ ...d, [name]: value }));
    requestKey.current = null;
  };

  function check(): boolean {
    const found: Record<string, string> = {};
    for (const f of textFields[tier]) {
      const p = problem(f.name, draft[f.name] ?? "");
      if (p) found[f.name] = p;
    }
    if (tier === "TIER_2") {
      if (!draft.documentType) found.documentType = "Choose a practice ID type.";
      if (!draft.selfie) found.selfie = "Choose the camera step or a sample portrait.";
      else if (draft.selfie === "CAMERA" && !camera.current?.captured) found.selfie = "Start the camera and take a picture first, or choose a sample portrait.";
    }
    if (tier === "TIER_3" && !draft.proofType) found.proofType = "Choose a practice bill type.";
    setErrors(found);
    return Object.keys(found).length === 0;
  }

  function toReview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setNote("");
    if (check()) setReviewing(true);
  }

  function back() {
    setDraft({});
    camera.current?.erase();
    onBack();
  }

  async function submit() {
    if (busy) return;
    setBusy(true);
    requestKey.current ??= crypto.randomUUID();
    const codes = Object.values(practiceBody(tier, draft)).filter((v) => v.startsWith("ZK-"));
    const practised = codes.some(simulatesFailure) || draft.selfie === "PORTRAIT_B";
    try {
      const result = await call<VerifyDecision>("verification-applications", {
        method: "POST",
        csrf: csrf(),
        body: { requestId: requestKey.current, targetTier: tier, practice: practiceBody(tier, draft) },
      }).catch(() => null);
      if (result?.status === 401) return onEnded();
      const refusal = result && result.status === 422 ? (result.data as unknown as { code?: string; field?: string } | null) : null;
      if (refusal?.field) {
        // The server refused a format: show the exact correction on that field and go back to editing.
        const field = refusal.field as TextField;
        setErrors({ [field]: refusal.code === "REAL_ID_REFUSED" ? problem(field, "123456789012") ?? "" : problem(field, "?") ?? "Check the format." });
        setReviewing(false);
        return;
      }
      if (result?.status === 200) {
        // Discard the typed values as soon as the server has its decision.
        setDraft({});
        camera.current?.erase();
        requestKey.current = null;
      } else if (!result) {
        setNote("No answer from the server. Press Submit again: the same request is reused, so nothing is sent twice.");
      }
      await onDecision(result, practised);
    } finally {
      setBusy(false);
    }
  }

  if (reviewing) {
    const rows: [string, string][] =
      tier === "TIER_1"
        ? [["Fictional alias", draft.alias ?? ""], ["Practice NIN code", mask(draft.practiceCode ?? "")]]
        : tier === "TIER_2"
          ? [
              ["Practice ID type", documentTypes[draft.documentType as keyof typeof documentTypes] ?? ""],
              ["Practice ID code", mask(draft.documentCode ?? "")],
              ["Selfie step", draft.selfie === "CAMERA" ? "On-device camera · the picture never leaves this page" : portraits[draft.selfie as keyof typeof portraits] ?? ""],
            ]
          : [
              ["Fictional address", `Unit ${draft.unit ?? ""}, Demo ${draft.street ?? ""}`],
              ["Practice bill", proofTypes[draft.proofType as keyof typeof proofTypes] ?? ""],
              ["Practice bill code", mask(draft.billCode ?? "")],
            ];
    return (
      <div className="mt-6 rounded-2xl border border-line p-5" data-testid="typed-review">
        <h3 ref={reviewHeading} tabIndex={-1} className="m-0 text-xl">Check your practice details</h3>
        <dl className="m-0 mt-3 grid gap-2">
          {rows.map(([k, v]) => (
            <div key={k} className="flex flex-wrap justify-between gap-x-4 border-b border-line pb-2 last:border-b-0">
              <dt className="text-muted">{k}</dt>
              <dd className="m-0 font-semibold">{v}</dd>
            </div>
          ))}
        </dl>
        <p className="m-0 mt-3 text-sm text-muted">
          Codes are masked here. Only a fixed practice code reaches ZubeKobo; what you typed is not stored.
          {tier === "TIER_3" ? " A reviewer decides Tier 3, and your Tier 2 limits apply until then." : ""}
        </p>
        {note ? <p className="m-0 mt-2 text-sm font-semibold text-warning" role="status">{note}</p> : null}
        <div className="mt-4 flex flex-wrap gap-2">
          <Button onClick={submit} disabled={busy} data-testid="typed-submit">
            {busy ? "Submitting…" : tier === "TIER_3" ? "Submit for review" : "Submit practice details"}
          </Button>
          <Button variant="outline" onClick={() => setReviewing(false)} disabled={busy} data-testid="typed-edit">Edit</Button>
        </div>
      </div>
    );
  }

  return (
    <form method="post" onSubmit={toReview} noValidate autoComplete="off" className="mt-6 grid gap-5" data-testid="typed-form">
      {tier === "TIER_2" ? (
        <fieldset className="m-0 grid gap-2 border-0 p-0">
          <legend className="mb-2 p-0 text-[15px] font-semibold">Practice ID type</legend>
          {Object.entries(documentTypes).map(([value, label]) => (
            <Choice key={value} name="documentType" value={value} label={label} checked={draft.documentType === value} onChange={() => set("documentType", value)} />
          ))}
          <FieldError name="documentType" errors={errors} />
        </fieldset>
      ) : null}
      {textFields[tier].map((f) => (
        <div key={f.name}>
          <label htmlFor={`typed-${f.name}`} className="block text-[15px] font-semibold">{f.label}</label>
          <div className="mt-1 flex items-center gap-2">
            {f.prefix ? <span className="font-semibold text-muted">{f.prefix}</span> : null}
            <input
              id={`typed-${f.name}`}
              name={f.name}
              value={draft[f.name] ?? ""}
              onChange={(e) => set(f.name, e.target.value)}
              inputMode={f.inputMode}
              maxLength={f.name === "unit" ? 3 : 24}
              spellCheck={false}
              autoCapitalize="off"
              aria-invalid={errors[f.name] ? true : undefined}
              aria-describedby={`typed-${f.name}-help`}
              className="min-h-12 w-full min-w-0 rounded-[var(--radius-control)] border border-line bg-card px-3"
            />
          </div>
          <p id={`typed-${f.name}-help`} className={`m-0 mt-1 text-sm ${errors[f.name] ? "font-semibold text-error" : "text-muted"}`} data-testid={`typed-${f.name}-help`}>
            {errors[f.name] ?? `Format: ${formats[f.name]}`}
          </p>
        </div>
      ))}
      {tier === "TIER_2" ? (
        <fieldset className="m-0 grid gap-2 border-0 p-0">
          <legend className="mb-2 p-0 text-[15px] font-semibold">Selfie step</legend>
          <Choice name="selfie" value="CAMERA" label="Use my camera · nothing leaves this device" checked={draft.selfie === "CAMERA"} onChange={() => set("selfie", "CAMERA")} />
          {draft.selfie === "CAMERA" ? (
            <Camera handle={camera} onUnavailable={(m) => { set("selfie", "PORTRAIT_A"); setNote(m.replace("A sample selfie is selected instead.", "Sample portrait A is selected instead.")); }} />
          ) : null}
          {Object.entries(portraits).map(([value, label]) => (
            <Choice key={value} name="selfie" value={value} label={label} checked={draft.selfie === value} onChange={() => { camera.current?.erase(); set("selfie", value); }} />
          ))}
          <FieldError name="selfie" errors={errors} />
          {note ? <p className="m-0 text-sm font-semibold text-warning" role="status">{note}</p> : null}
        </fieldset>
      ) : null}
      {tier === "TIER_3" ? (
        <>
          <fieldset className="m-0 grid gap-2 border-0 p-0">
            <legend className="mb-2 p-0 text-[15px] font-semibold">Practice bill type</legend>
            {Object.entries(proofTypes).map(([value, label]) => (
              <Choice key={value} name="proofType" value={value} label={label} checked={draft.proofType === value} onChange={() => set("proofType", value)} />
            ))}
            <FieldError name="proofType" errors={errors} />
          </fieldset>
          <BillPreview draft={draft} />
        </>
      ) : null}
      <p className="m-0 text-sm text-muted">A practice code ending in 0000 deliberately simulates a failed check{tier === "TIER_2" ? ", and sample portrait B the retake case" : ""}.</p>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" data-testid="typed-continue">Continue to review</Button>
        <Button variant="outline" onClick={back}>Back</Button>
      </div>
    </form>
  );
}

function Choice({ name, value, label, checked, onChange }: { name: string; value: string; label: string; checked: boolean; onChange: () => void }) {
  return (
    <label className={`flex min-h-12 cursor-pointer items-center gap-3 rounded-2xl border p-3 transition ${checked ? "border-brand bg-soft" : "border-line bg-card hover:border-muted"}`}>
      <input type="radio" name={`typed-${name}`} value={value} checked={checked} onChange={onChange} className="size-5 shrink-0 accent-[var(--zk-emerald)]" />
      <span className="font-semibold">{label}</span>
    </label>
  );
}

function FieldError({ name, errors }: { name: string; errors: Record<string, string> }) {
  return errors[name] ? <p className="m-0 text-sm font-semibold text-error" data-testid={`typed-${name}-help`}>{errors[name]}</p> : null;
}

/** A watermarked fictional bill drawn in the page from the typed values (React escapes the text). */
function BillPreview({ draft }: { draft: Draft }) {
  const kind = draft.proofType === "WATER" ? "Water" : "Electricity";
  return (
    <figure className="relative m-0 overflow-hidden rounded-2xl border border-dashed border-warning/60 bg-white p-4 text-[#082F29]" aria-label="Preview of your practice bill" data-testid="bill-preview">
      <span className="pointer-events-none absolute inset-0 grid place-items-center text-[34px] font-extrabold uppercase tracking-[0.2em] text-warning/15 [transform:rotate(-18deg)]" aria-hidden="true">
        Practice only
      </span>
      <b className="block text-xs uppercase tracking-[0.12em] text-warning">Practice bill · not a real document</b>
      <p className="m-0 mt-2 font-semibold">ZubeKobo {kind} (fictional)</p>
      <p className="m-0 text-sm">Unit {draft.unit || "—"}, Demo {draft.street || "—"}</p>
      <p className="m-0 text-sm">Reference {draft.billCode ? mask(draft.billCode) : "ZK-BILL-••••"}</p>
      <figcaption className="mt-2 text-xs text-muted">Drawn on this page from what you typed. Nothing is uploaded.</figcaption>
    </figure>
  );
}
