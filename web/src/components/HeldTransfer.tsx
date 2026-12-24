import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/Button";
import { Icon } from "@/components/Icon";
import { call, type Hold } from "@/lib/api";
import { formatDateTime, formatKobo } from "@/lib/money";

/**
 * M4: a transfer Shield held for a quick check. Says plainly that nothing has left the account, why it was
 * held (the AI explanation is labelled; it only restates the facts) and lets the customer cancel while it
 * waits. Java decides everything; this only shows what /customer/holds returns.
 */
export function HeldTransfer({ hold, csrf, onChanged, headingId }: { hold: Hold; csrf: string | null; onChanged: () => void; headingId?: string }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const waiting = hold.state === "HELD";
  const title =
    hold.state === "HELD" ? "Waiting for a quick check"
      : hold.state === "SENT" ? "Checked and sent"
        : hold.state === "REJECTED" ? "Not sent after the check"
          : "You cancelled this transfer";

  async function cancel() {
    if (busy) return;
    setBusy(true);
    setMessage(null);
    const r = await call<{ state: string }>(`holds/${hold.paymentId}/cancel`, { method: "POST", csrf }).catch(() => null);
    setBusy(false);
    if (r?.status === 200) {
      setMessage("Cancelled. The money is available again.");
      onChanged();
    } else if (r?.status === 409) {
      setMessage("This transfer was already checked. Refreshing…");
      onChanged();
    } else {
      setMessage("We couldn’t cancel it just now. Please try again.");
    }
  }

  return (
    <article className={`rounded-2xl border p-4 ${waiting ? "border-warning/50 bg-card" : "border-line bg-card"}`} data-testid="held-transfer" data-state={hold.state}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p id={headingId} tabIndex={headingId ? -1 : undefined} className="m-0 flex items-center gap-2 font-semibold">
            <Icon name="shield" /> {title}
          </p>
          <p className="m-0 mt-1 text-[15px] text-muted">
            {formatKobo(hold.amountKobo)} to {hold.counterparty}
            {hold.accountNumber ? <span className="font-mono"> · {hold.accountNumber}</span> : null} · held {formatDateTime(hold.heldAt)}
          </p>
        </div>
        <span className="amount text-lg font-bold">{formatKobo(hold.amountKobo)}</span>
      </div>
      {waiting ? (
        <p className="m-0 mt-3 text-[15px]">Your recipient hasn’t been paid. This amount is reserved until a person checks the transfer. Nothing has left your account.</p>
      ) : null}
      {hold.explanation ? (
        <div className="mt-3 rounded-xl bg-soft p-3">
          <p className="m-0 text-[15px]" data-testid="held-explanation">{hold.explanation.text}</p>
          <p className="m-0 mt-1 text-xs text-muted" data-testid="held-source">
            {hold.explanation.source === "MODEL" ? "Written by AI from these facts only, then checked by ZubeKobo." : "Written by ZubeKobo from these facts."}
          </p>
        </div>
      ) : null}
      {hold.reasons.length ? (
        <ul className="m-0 mt-3 list-disc pl-5 text-sm text-muted" aria-label="Why it was held">
          {hold.reasons.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
      ) : null}
      {hold.state === "SENT" && hold.reference ? (
        <p className="m-0 mt-3 text-sm">
          <Link href={`/receipt?id=${hold.paymentId}`} className="font-semibold underline underline-offset-4">View receipt</Link>
        </p>
      ) : null}
      {waiting ? (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Button size="sm" variant="outline" onClick={cancel} disabled={busy} data-testid="held-cancel">
            {busy ? "Cancelling…" : "Cancel transfer"}
          </Button>
          <span className="text-sm text-muted">We’ll tell you in your inbox when it’s checked.</span>
        </div>
      ) : null}
      <p role="status" className={message ? "m-0 mt-2 text-sm font-medium" : "sr-only"} data-testid="held-status">{message}</p>
    </article>
  );
}
