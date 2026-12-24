import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Button } from "./Button";
import { Icon } from "./Icon";
import { PinInput } from "./PinInput";
import type { Result } from "@/lib/api";
import { PIN_SHAPE, passkeyProof, passkeysSupported, refusal, securityState, type Operation, type Proof, type SecurityState } from "@/lib/approval";

/**
 * The approval step of a protected action: Confirm with PIN, Use passkey (when enrolled and available),
 * Forgot PIN? and Cancel. `submit` sends the action with exactly one proof; a refusal is explained here,
 * anything else is the parent's to handle. Cancelling a passkey prompt never submits anything.
 */
export function Approve({
  operation,
  subject,
  csrf,
  submit,
  onCancel,
  cancelLabel = "Cancel",
  confirmLabel = "Confirm with PIN",
  busy,
}: {
  operation: Operation;
  subject: string;
  csrf: string | null;
  submit: (proof: Proof) => Promise<Result<unknown> | null>;
  /** Omit when there is no safe way back (after a lost reply only a retry is offered). */
  onCancel?: () => void;
  cancelLabel?: string;
  confirmLabel?: string;
  busy: boolean;
}) {
  const [state, setState] = useState<SecurityState | null>(null);
  const [pin, setPin] = useState("");
  const [message, setMessage] = useState<{ text: string; setUp?: boolean; locked?: boolean } | null>(null);
  const [working, setWorking] = useState(false);
  const status = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    securityState().then(setState);
  }, []);

  function say(m: { text: string; setUp?: boolean; locked?: boolean } | null) {
    setMessage(m);
    if (m) requestAnimationFrame(() => status.current?.focus());
  }

  async function send(proof: Proof) {
    setWorking(true);
    try {
      const result = await submit(proof);
      const r = refusal(result);
      if (r) say(r);
      if (r?.code === "INVALID_PIN" || r?.locked) setPin("");
    } finally {
      setWorking(false);
    }
  }

  async function withPin() {
    if (!PIN_SHAPE.test(pin)) {
      say({ text: "Enter all six digits of your transaction PIN." });
      return;
    }
    const proof = { pin };
    setPin(""); // cleared as soon as it is sent
    await send(proof);
  }

  const disabled = busy || working;
  if (!state) return <p className="m-0 mt-4 h-24 animate-shimmer rounded-2xl bg-soft" aria-label="Loading" />;

  // Freezing blocks outgoing actions, not the unfreeze itself (Java allows UNFREEZE while frozen).
  if (state.frozen && operation !== "UNFREEZE") {
    return (
      <div className="mt-5 rounded-2xl border border-warning/40 bg-card p-4" data-testid="approve-frozen">
        <p className="m-0 font-semibold">Outgoing payments are frozen.</p>
        <p className="m-0 mt-1 text-[15px] text-muted">Unfreeze them in Security to continue. Money can still come in.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Link href="/security" className="inline-flex min-h-11 items-center rounded-full bg-brand px-4 font-semibold text-on-brand">
            Go to Security
          </Link>
          {onCancel ? (
            <Button size="sm" variant="ghost" onClick={onCancel}>
              Cancel
            </Button>
          ) : null}
        </div>
      </div>
    );
  }

  if (!state.pinSet && state.passkeys.length === 0) {
    return (
      <div className="mt-5 rounded-2xl bg-soft p-4" data-testid="approve-setup">
        <p className="m-0 font-semibold">Create your transaction PIN</p>
        <p className="m-0 mt-1 text-[15px] text-muted">Every payment needs your approval. Set up a six-digit PIN first; it takes a minute.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Link href="/security?setup=pin" className="inline-flex min-h-11 items-center rounded-full bg-brand px-4 font-semibold text-on-brand">
            Create PIN
          </Link>
          {onCancel ? (
            <Button size="sm" variant="ghost" onClick={onCancel}>
              Later
            </Button>
          ) : null}
        </div>
      </div>
    );
  }

  const passkey = state.passkeys.length > 0 && state.passkeysAvailable && passkeysSupported();
  return (
    <div className="mt-5 grid gap-4" data-testid="approve">
      {state.pinSet ? (
        <form method="post"
          onSubmit={(e) => {
            e.preventDefault();
            withPin();
          }}
          className="grid gap-3"
        >
          <PinInput label="Transaction PIN" value={pin} onChange={setPin} hint="Six digits. Never share it." />
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={disabled} data-testid="approve-pin">
              {disabled ? "Checking…" : confirmLabel}
            </Button>
            {passkey ? (
              <Button variant="outline" onClick={withPasskeyOnce} disabled={disabled} data-testid="approve-passkey">
                <Icon name="shield" /> Use passkey
              </Button>
            ) : null}
            {onCancel ? (
              <Button variant="ghost" onClick={onCancel} disabled={disabled}>
                {cancelLabel}
              </Button>
            ) : null}
          </div>
        </form>
      ) : (
        <div className="flex flex-wrap gap-2">
          {passkey ? (
            <Button onClick={withPasskeyOnce} disabled={disabled} data-testid="approve-passkey">
              <Icon name="shield" /> Use passkey
            </Button>
          ) : null}
          {onCancel ? (
            <Button variant="ghost" onClick={onCancel} disabled={disabled}>
              {cancelLabel}
            </Button>
          ) : null}
        </div>
      )}
      <p ref={status} tabIndex={-1} role="status" className={message ? "m-0 rounded-xl border border-error/40 bg-card px-4 py-3 text-[15px] font-medium text-error" : "sr-only"} data-testid="approve-status">
        {message?.text}
      </p>
      <p className="m-0 text-sm">
        <Link href="/security#recovery" className="font-semibold underline underline-offset-4">
          Forgot PIN?
        </Link>
      </p>
    </div>
  );

  async function withPasskeyOnce() {
    setWorking(true);
    let proof: Proof | null = null;
    try {
      proof = await passkeyProof(operation, subject, csrf);
    } finally {
      setWorking(false);
    }
    if (!proof) {
      say({ text: "The passkey wasn’t used, so nothing was sent. You can try again or use your PIN." });
      return;
    }
    await send(proof);
  }
}
