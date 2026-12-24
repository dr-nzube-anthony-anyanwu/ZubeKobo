import Link from "next/link";
import { useRouter } from "next/router";
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { AppShell } from "@/components/AppShell";
import { Approve } from "@/components/Approve";
import { HeldTransfer } from "@/components/HeldTransfer";
import { Button } from "@/components/Button";
import { Field } from "@/components/Field";
import { Icon } from "@/components/Icon";
import { PinInput } from "@/components/PinInput";
import { Status } from "@/components/Status";
import { call, explain, type Hold, type Me } from "@/lib/api";
import { PIN_SHAPE, createPasskey, eventWords, passkeysSupported, refusal, type SecurityState } from "@/lib/approval";
import { formatDateTime } from "@/lib/money";
import { useSession } from "@/lib/useSession";
import { useStatus } from "@/lib/useStatus";


type Task = null | "create" | "change" | "recovery" | "unfreeze" | "passkey" | { remove: string };

export default function SecurityCentre() {
  const router = useRouter();
  const status = useStatus();
  const [state, setState] = useState<SecurityState | null>(null);
  const [task, setTask] = useState<Task>(null);
  const [needPassword, setNeedPassword] = useState(false);
  const [busy, setBusy] = useState(false);

  const [holds, setHolds] = useState<Hold[]>([]);
  const load = useCallback(async (_me: Me, isCurrent: () => boolean) => {
    const [r, h] = await Promise.all([call<SecurityState>("security"), call<{ items: Hold[] }>("holds").catch(() => null)]);
    if (isCurrent() && r.status === 200) setState(r.data);
    if (isCurrent() && h?.status === 200 && h.data) setHolds(h.data.items);
  }, []);
  const holdTries = useRef(0);
  useEffect(() => {
    // M4: while an AI explanation is being written in the background, refresh the held transfers a few times.
    if (!holds.some((h) => h.explanation?.updating) || holdTries.current >= 4) return;
    holdTries.current += 1;
    const t = setTimeout(async () => {
      const h = await call<{ items: Hold[] }>("holds").catch(() => null);
      if (h?.status === 200 && h.data) setHolds(h.data.items);
    }, 2500);
    return () => clearTimeout(t);
  }, [holds]);
  const session = useSession(load);
  const csrf = session.csrf.current;

  // /security?setup=pin opens PIN creation straight away (from a payment that needed it).
  useEffect(() => {
    if (router.isReady && router.query.setup === "pin" && state && !state.pinSet) begin("create");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router.isReady, router.query.setup, state?.pinSet]);

  // Changes to security settings start with a fresh password check (five minutes).
  function begin(next: Task) {
    status.say("");
    setTask(next);
    setNeedPassword(!state?.reauthenticated && next !== null);
  }

  async function reauth(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const password = String(new FormData(event.currentTarget).get("password") ?? "");
    if (!password) return status.say("Enter your password.");
    setBusy(true);
    try {
      const r = await call("security/reauth", { method: "POST", csrf, body: { password } }).catch(() => null);
      if (r?.status === 200) {
        setNeedPassword(false);
        await session.refresh();
      } else status.say(r?.status === 429 ? explain(r, "") : "That password didn’t match. Nothing was changed.");
    } finally {
      setBusy(false);
    }
  }

  async function done(message: string) {
    setTask(null);
    status.say(message, "ok");
    await session.refresh();
  }

  async function freeze() {
    setBusy(true);
    try {
      const r = await call("security/freeze", { method: "POST", csrf }).catch(() => null);
      if (r?.status === 200) await done("Outgoing payments are frozen. Money can still come in.");
      else status.say("We couldn’t freeze payments. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function signOutEverywhere() {
    setBusy(true);
    const r = await call("security/sign-out-everywhere", { method: "POST", csrf }).catch(() => null);
    setBusy(false);
    if (r?.status === 204) router.replace("/login?notice=signedout");
    else status.say("We couldn’t sign out everywhere. Please try again.");
  }

  async function revoke(id: string) {
    const r = await call(`security/sessions/${id}/revoke`, { method: "POST", csrf }).catch(() => null);
    if (r?.status === 204) await done("That session was ended.");
    else status.say("We couldn’t end that session.");
  }

  async function removePasskey(id: string) {
    const r = await call(`security/passkeys/${id}/remove`, { method: "POST", csrf }).catch(() => null);
    if (r?.status === 204) await done("Passkey removed.");
    else status.say(refusal(r)?.text ?? "We couldn’t remove that passkey.");
  }

  return (
    <AppShell session={session} current="security" title="Security">
      <div className="animate-rise">
        <h1 className="m-0 text-[clamp(30px,4vw,42px)] font-extrabold">Security</h1>
        <p className="m-0 mt-2 text-lg text-muted">Choose how you approve payments, freeze them in an emergency and see who is signed in.</p>
      </div>
      <Status ref={status.ref} message={status.message} tone={status.tone} />

      {needPassword && task ? (
        <section aria-labelledby="reauth-title" className="rounded-[var(--radius-panel)] border border-brand/40 bg-card p-6" data-testid="reauth">
          <h2 id="reauth-title" className="m-0 text-xl">
            Confirm it’s you
          </h2>
          <p className="m-0 mt-1 text-muted">Enter your sign-in password to change security settings.</p>
          <form method="post" onSubmit={reauth} className="mt-4 grid max-w-[420px] gap-3">
            <Field label="Password" name="password" type="password" autoComplete="current-password" autoFocus />
            <div className="flex gap-2">
              <Button type="submit" disabled={busy}>
                Continue
              </Button>
              <Button variant="ghost" onClick={() => setTask(null)}>
                Cancel
              </Button>
            </div>
          </form>
        </section>
      ) : null}

      {!state ? (
        <p className="m-0 h-40 animate-shimmer rounded-[var(--radius-panel)] bg-soft" aria-label="Loading" />
      ) : (
        <div className="grid items-start gap-6 lg:grid-cols-2 [&>*]:min-w-0">
          <Card id="pin-title" title="Transaction PIN" testid="pin-card">
            {!state.pinAvailable ? <p className="m-0 font-semibold text-warning">Approvals are unavailable on this server, so payments are paused.</p> : null}
            <p className="m-0 text-[15px]" data-testid="pin-status">
              {state.resetAllowed
                ? "Your PIN reset was approved. Choose a new PIN."
                : state.pinSet
                  ? "Your PIN approves every payment, saved recipient and loan."
                  : "Create a six-digit PIN to approve payments. You can still receive money without one."}
            </p>
            {state.lockedUntil || state.recoveryRequired ? (
              <p className="m-0 mt-2 font-semibold text-warning" data-testid="locked">
                {state.recoveryRequired ? "Approvals are locked until a PIN reset is reviewed." : `Approvals are locked until ${formatDateTime(state.lockedUntil as string)}.`}
              </p>
            ) : null}
            {task === "create" && !needPassword ? (
              <PinCreate csrf={csrf} onDone={() => done("Your transaction PIN is ready.")} onCancel={() => setTask(null)} />
            ) : task === "change" && !needPassword ? (
              <PinChange csrf={csrf} onDone={() => done("Your PIN was changed.")} onCancel={() => setTask(null)} />
            ) : (
              <div className="mt-4 flex flex-wrap gap-2">
                {!state.pinSet ? (
                  <Button onClick={() => begin("create")} disabled={!state.pinAvailable} data-testid="pin-create">
                    {state.resetAllowed ? "Choose a new PIN" : "Create PIN"}
                  </Button>
                ) : (
                  <Button variant="outline" onClick={() => begin("change")} data-testid="pin-change">
                    Change PIN
                  </Button>
                )}
              </div>
            )}
            <div id="recovery" className="mt-5 scroll-mt-6 border-t border-line pt-4">
              <h3 className="m-0 text-lg">Forgot PIN?</h3>
              {state.recovery === "PENDING" ? (
                <p className="m-0 mt-1 text-[15px]" data-testid="recovery-pending">
                  A reviewer is checking your request. Nobody at ZubeKobo can see or choose your PIN. You can still receive money and freeze payments.
                </p>
              ) : (
                <>
                  <p className="m-0 mt-1 text-[15px] text-muted">
                    Ask for a reset. A reviewer checks it; then you sign in again and choose a new PIN. Your other sessions end.
                  </p>
                  {task === "recovery" && !needPassword ? (
                    <Recovery csrf={csrf} onDone={() => done("PIN reset requested. A reviewer will check it.")} />
                  ) : (
                    <Button size="sm" variant="ghost" className="mt-2" onClick={() => begin("recovery")} data-testid="recovery-start" disabled={!state.pinSet && !state.recoveryRequired}>
                      Request a PIN reset
                    </Button>
                  )}
                </>
              )}
            </div>
          </Card>

          <Card id="freeze-title" title="Freeze outgoing payments" testid="freeze-card">
            <p className="m-0 text-[15px]" data-testid="freeze-status">
              {state.frozen ? "Outgoing payments are frozen. Money can still come in." : "Lost your phone or seen something odd? Freeze stops every outgoing payment at once."}
            </p>
            {state.frozen ? (
              task === "unfreeze" && !needPassword ? (
                <Approve
                  operation="UNFREEZE"
                  subject="unfreeze"
                  csrf={csrf}
                  busy={busy}
                  confirmLabel="Unfreeze with PIN"
                  onCancel={() => setTask(null)}
                  submit={async (proof) => {
                    const r = await call("security/unfreeze", { method: "POST", csrf, body: proof }).catch(() => null);
                    if (r?.status === 200) await done("Outgoing payments are allowed again.");
                    return r;
                  }}
                />
              ) : (
                <Button className="mt-4" onClick={() => begin("unfreeze")} data-testid="unfreeze">
                  Unfreeze
                </Button>
              )
            ) : (
              <Button className="mt-4" onClick={freeze} disabled={busy} data-testid="freeze">
                <Icon name="shield" /> Freeze now
              </Button>
            )}
          </Card>

          <Card id="passkeys-title" title="Passkeys" testid="passkey-card">
            <p className="m-0 text-[15px] text-muted">
              Approve payments with your device’s fingerprint, face or screen lock instead of typing your PIN. ZubeKobo never receives your
              fingerprint or face.
            </p>
            {state.passkeys.length ? (
              <ul className="m-0 mt-3 list-none p-0" data-testid="passkeys">
                {state.passkeys.map((k) => (
                  <li key={k.id} className="flex items-center justify-between gap-3 border-t border-line py-3 first:border-t-0">
                    <span>
                      <span className="block font-semibold">{k.label}</span>
                      <span className="block text-sm text-muted">Added {formatDateTime(k.createdAt)}</span>
                    </span>
                    <Button size="sm" variant="ghost" onClick={() => (state.reauthenticated ? removePasskey(k.id) : begin({ remove: k.id }))}>
                      Remove
                    </Button>
                  </li>
                ))}
              </ul>
            ) : null}
            {typeof task === "object" && task && "remove" in task && !needPassword ? <RemoveNow run={() => removePasskey(task.remove)} /> : null}
            {state.passkeysAvailable && passkeysSupported() ? (
              task === "passkey" && !needPassword ? (
                <AddPasskey csrf={csrf} onDone={() => done("Passkey added. You can use it to approve payments.")} onCancel={() => setTask(null)} />
              ) : (
                <Button className="mt-4" variant="outline" onClick={() => begin("passkey")} disabled={!state.pinSet} data-testid="passkey-add">
                  Add a passkey
                </Button>
              )
            ) : (
              <p className="m-0 mt-3 text-sm text-muted" data-testid="passkey-unavailable">
                Passkeys need ZubeKobo opened at <strong>http://localhost:8080</strong> in a browser that supports them.
              </p>
            )}
          </Card>

          {holds.length ? (
            <div id="held" className="scroll-mt-6">
              <Card id="held-card-title" title="Held transfers" testid="held-card">
                <p className="m-0 text-[15px] text-muted">ZubeKobo Shield holds a transfer that looks different from how you usually pay, until a person checks it. Nothing leaves your account while it waits.</p>
                <div className="mt-4 grid gap-3">
                  {holds.slice(0, 5).map((h) => (
                    <HeldTransfer key={h.paymentId} hold={h} csrf={csrf} onChanged={() => void session.refresh()} />
                  ))}
                </div>
              </Card>
            </div>
          ) : null}

          <Card id="sessions-title" title="Where you’re signed in" testid="sessions-card">
            <ul className="m-0 list-none p-0" data-testid="sessions">
              {state.sessions.map((s) => (
                <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-line py-3 first:border-t-0">
                  <span>
                    <span className="block font-semibold">
                      {s.label}
                      {s.current ? <span className="ml-2 rounded-full bg-soft px-2 py-0.5 text-xs">This device</span> : null}
                    </span>
                    <span className="block text-sm text-muted">Signed in {formatDateTime(s.signedInAt)}</span>
                  </span>
                  {!s.current ? (
                    <Button size="sm" variant="ghost" onClick={() => revoke(s.id)}>
                      Sign out
                    </Button>
                  ) : null}
                </li>
              ))}
            </ul>
            <Button className="mt-3" variant="outline" size="sm" onClick={signOutEverywhere} disabled={busy} data-testid="sign-out-everywhere">
              Sign out everywhere
            </Button>
          </Card>

          <Card id="activity-title" title="Security activity" testid="security-activity">
            {state.events.length === 0 ? (
              <p className="m-0 text-muted">Nothing yet.</p>
            ) : (
              <ul className="m-0 list-none p-0">
                {state.events.slice(0, 12).map((e) => (
                  <li key={e.id} className="border-t border-line py-2.5 text-[15px] first:border-t-0">
                    <span className="font-semibold">{eventWords[e.kind] ?? e.kind}</span>
                    <span className="block text-sm text-muted">
                      {formatDateTime(e.at)}
                      {e.detail ? ` · ${e.detail}` : ""}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card id="limits-title" title="Limits" testid="limits-card">
            <p className="m-0 text-[15px] text-muted">A PIN approves payments but never raises your limits. Limits depend on your verification tier.</p>
            <Link href="/verify" className="mt-3 inline-block font-semibold underline underline-offset-4">
              View tier and limits
            </Link>
          </Card>
        </div>
      )}
    </AppShell>
  );
}

function Card({ id, title, testid, children }: { id: string; title: string; testid: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="rounded-[var(--radius-panel)] border border-line bg-card p-6" data-testid={testid}>
      <h2 id={id} className="m-0 mb-3 text-xl">
        {title}
      </h2>
      {children}
    </section>
  );
}

function RemoveNow({ run }: { run: () => void }) {
  useEffect(() => {
    run();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return null;
}

/** Choose, then confirm. The two are compared here; only the chosen PIN is sent, once. */
function PinCreate({ csrf, onDone, onCancel }: { csrf: string | null; onDone: () => void; onCancel: () => void }) {
  const [first, setFirst] = useState("");
  const [second, setSecond] = useState("");
  const [stage, setStage] = useState<1 | 2>(1);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (stage === 1) {
      if (!PIN_SHAPE.test(first)) return setMessage("Enter six digits.");
      setMessage("");
      return setStage(2);
    }
    if (second !== first) {
      setSecond("");
      return setMessage("The two PINs don’t match. Try confirming again.");
    }
    setBusy(true);
    const pin = first;
    setFirst("");
    setSecond("");
    const r = await call<{ reason?: string; code?: string }>("security/pin", { method: "POST", csrf, body: { pin } }).catch(() => null);
    setBusy(false);
    if (r?.status === 201) return onDone();
    setStage(1);
    const data = r?.data as { code?: string; reason?: string } | null;
    setMessage(
      data?.code === "PIN_INVALID"
        ? data.reason === "TOO_SIMPLE"
          ? "That PIN is too easy to guess. Avoid repeats like 111111 and runs like 123456."
          : "Use exactly six digits."
        : (refusal(r)?.text ?? "We couldn’t save your PIN. Please try again."),
    );
  }

  return (
    <form method="post" onSubmit={submit} className="mt-4 grid gap-3" data-testid="pin-create-form">
      {stage === 1 ? (
        <PinInput key="first" label="Create your transaction PIN" value={first} onChange={setFirst} hint="Choose six digits you don’t use for real banking." autoFocus />
      ) : (
        <PinInput key="second" label="Confirm your PIN" value={second} onChange={setSecond} hint="Enter the same six digits again." autoFocus />
      )}
      <p role="status" className={message ? "m-0 text-[15px] font-medium text-error" : "sr-only"}>
        {message}
      </p>
      <div className="flex gap-2">
        <Button type="submit" disabled={busy}>
          {stage === 1 ? "Continue" : "Save PIN"}
        </Button>
        <Button variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

function PinChange({ csrf, onDone, onCancel }: { csrf: string | null; onDone: () => void; onCancel: () => void }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const [message, setMessage] = useState("");
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (![current, next, again].every((p) => PIN_SHAPE.test(p))) return setMessage("Enter six digits in each box.");
    if (next !== again) return setMessage("The new PINs don’t match.");
    const body = { currentPin: current, newPin: next };
    setCurrent("");
    setNext("");
    setAgain("");
    const r = await call("security/pin/change", { method: "POST", csrf, body }).catch(() => null);
    if (r?.status === 200) return onDone();
    const data = r?.data as { code?: string; reason?: string } | null;
    setMessage(data?.code === "PIN_INVALID" ? "That new PIN is too easy to guess." : (refusal(r)?.text ?? "We couldn’t change your PIN."));
  }
  return (
    <form method="post" onSubmit={submit} className="mt-4 grid gap-3" data-testid="pin-change-form">
      <PinInput label="Current PIN" value={current} onChange={setCurrent} autoFocus />
      <PinInput label="New PIN" value={next} onChange={setNext} />
      <PinInput label="Confirm new PIN" value={again} onChange={setAgain} />
      <p role="status" className={message ? "m-0 text-[15px] font-medium text-error" : "sr-only"}>
        {message}
      </p>
      <div className="flex gap-2">
        <Button type="submit">Change PIN</Button>
        <Button variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

function Recovery({ csrf, onDone }: { csrf: string | null; onDone: () => void }) {
  const [message, setMessage] = useState("");
  return (
    <div className="mt-3 grid gap-2">
      <Button
        size="sm"
        data-testid="recovery-confirm"
        onClick={async () => {
          const r = await call("security/recovery", { method: "POST", csrf }).catch(() => null);
          if (r?.status === 200) onDone();
          else setMessage(refusal(r)?.text ?? "We couldn’t send the request.");
        }}
      >
        Send reset request
      </Button>
      <p role="status" className={message ? "m-0 text-[15px] text-error" : "sr-only"}>
        {message}
      </p>
    </div>
  );
}

function AddPasskey({ csrf, onDone, onCancel }: { csrf: string | null; onDone: () => void; onCancel: () => void }) {
  const [pin, setPin] = useState("");
  const [label, setLabel] = useState("This device");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!PIN_SHAPE.test(pin)) return setMessage("Enter your six-digit PIN to add a passkey.");
    setBusy(true);
    try {
      const options = await call<Parameters<typeof createPasskey>[0]>("security/passkeys/options", { method: "POST", csrf, body: { pin } }).catch(() => null);
      setPin("");
      if (!options || options.status !== 200 || !options.data) return setMessage(refusal(options)?.text ?? "We couldn’t start adding a passkey.");
      const created = await createPasskey(options.data);
      if (!created) return setMessage("The passkey wasn’t created. Nothing was changed.");
      const r = await call("security/passkeys", { method: "POST", csrf, body: { challengeId: created.challengeId, label: label.trim() || "This device", credential: created.credential } }).catch(() => null);
      if (r?.status === 201) return onDone();
      setMessage(refusal(r)?.text ?? "That passkey couldn’t be verified. Nothing was changed.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <form method="post" onSubmit={submit} className="mt-4 grid gap-3" data-testid="passkey-form">
      <Field label="Name for this passkey" value={label} onChange={(e) => setLabel(e.target.value)} maxLength={40} />
      <PinInput label="Transaction PIN" value={pin} onChange={setPin} hint="Your PIN approves adding a passkey." />
      <p role="status" className={message ? "m-0 text-[15px] font-medium text-error" : "sr-only"}>
        {message}
      </p>
      <div className="flex gap-2">
        <Button type="submit" disabled={busy}>
          {busy ? "Waiting for your device…" : "Add passkey"}
        </Button>
        <Button variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
