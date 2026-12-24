import { useState, type ReactNode } from "react";
import { Mark } from "./Brand";
import { Icon } from "./Icon";
import type { Receipt as ReceiptData } from "@/lib/api";
import { formatDateTime, formatKobo } from "@/lib/money";

/** Why a payment was declined, in the customer's words. Limits come from Java when available. */
export function declineText(reason: ReceiptData["reason"], remainingKobo?: number, perPaymentKobo?: number): string {
  switch (reason) {
    case "LIMIT_UNVERIFIED":
      return "Finish setup to start sending money.";
    case "LIMIT_SINGLE":
      return perPaymentKobo !== undefined ? `That is more than your per-payment limit of ${formatKobo(perPaymentKobo)}.` : "That is more than your per-payment limit.";
    case "LIMIT_DAILY":
      return remainingKobo !== undefined
        ? `That would go over your daily limit. You can still send ${formatKobo(remainingKobo)} today.`
        : "That would go over your daily limit.";
    case "INSUFFICIENT_FUNDS":
      return "You do not have enough in your wallet for that payment.";
    default:
      return "That payment was declined.";
  }
}

/**
 * A transfer receipt exactly as Java returned it. Printing shows only this card (see globals.css).
 * Every printed copy says it is simulated.
 */
export function Receipt({ receipt, children, why }: { receipt: ReceiptData; children?: ReactNode; why?: string }) {
  const [copied, setCopied] = useState(false);
  const out = receipt.direction === "OUT";
  const posted = receipt.state === "POSTED";
  const title = posted ? (out ? "Transfer successful" : "Money received") : "Transfer declined";

  async function copy() {
    try {
      if (!receipt.reference) return;
      await navigator.clipboard.writeText(receipt.reference);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <article aria-labelledby="receipt-title" className="print-receipt mx-auto w-full max-w-[480px] overflow-hidden rounded-[28px] border border-line bg-card shadow-[0_18px_44px_#001e1b1a]" data-testid="receipt">
      <header className="flex items-center justify-between gap-3 bg-emerald px-6 py-4 text-ivory">
        <span className="flex items-center gap-2 font-heading text-lg font-extrabold tracking-[-0.04em]">
          <Mark inverse className="w-8" /> ZubeKobo
        </span>
        <span className="text-sm text-mist">Simulated receipt</span>
      </header>
      <div className="px-6 pb-6 pt-7 text-center">
        <span className={`mx-auto grid size-14 place-items-center rounded-full ${posted ? "bg-accent text-on-accent" : "bg-soft text-warning"}`}>
          <Icon name={posted ? "check" : "close"} className="size-7" />
        </span>
        <h2 id="receipt-title" tabIndex={-1} className="m-0 mt-4 text-2xl" data-testid="receipt-title">
          {title}
        </h2>
        <p className="amount m-0 mt-2 font-body text-[40px] font-bold tracking-[-0.035em]" data-testid="receipt-amount">
          {formatKobo(receipt.amountKobo)}
        </p>
        {!posted ? (
          <p className="m-0 mt-1 font-semibold text-warning" data-testid="receipt-declined">
            No money moved. {why ?? declineText(receipt.reason)}
          </p>
        ) : null}
      </div>
      <dl className="m-0 grid gap-0 border-t border-dashed border-line px-6 py-2 text-[15px]">
        <Row label={out ? "To" : "From"}>
          <span data-testid="receipt-party">{receipt.counterparty}</span>
        </Row>
        <Row label="Account">
          <span className="font-mono text-[13px]">{receipt.counterpartyReference}</span>
        </Row>
        <Row label="Date">{formatDateTime(receipt.at)} Lagos time</Row>
        {out ? <Row label="Fee">{formatKobo(0)}</Row> : null}
        <Row label="Status">{posted ? "Completed" : "Declined"}</Row>
        <Row label="Reference">
          <span className="flex items-center justify-end gap-1">
            <code className="break-all font-mono text-[12px]" data-testid="receipt-reference">
              {receipt.reference}
            </code>
            <button type="button" onClick={copy} className="no-print inline-flex size-11 shrink-0 items-center justify-center rounded-full hover:bg-soft" aria-label="Copy reference">
              <Icon name={copied ? "check" : "copy"} className="size-4" />
            </button>
          </span>
        </Row>
      </dl>
      <p className="m-0 border-t border-line bg-soft px-6 py-3 text-center text-sm text-muted">
        Banking simulation · No real money moved
      </p>
      {children ? <div className="no-print flex flex-wrap justify-center gap-3 px-6 py-5">{children}</div> : null}
    </article>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 border-b border-line/70 py-3 last:border-b-0">
      <dt className="shrink-0 text-muted">{label}</dt>
      <dd className="m-0 min-w-0 text-right font-semibold">{children}</dd>
    </div>
  );
}
