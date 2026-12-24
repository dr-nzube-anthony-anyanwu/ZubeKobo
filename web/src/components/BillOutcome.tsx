import type { ReactNode } from "react";
import { Mark } from "./Brand";
import { Icon } from "./Icon";
import type { Bill } from "@/lib/api";
import { formatDateTime, formatKobo } from "@/lib/money";

/** Why a bill was declined, in the customer's words. Limits come from Java when available. */
export function billDeclineText(reason: Bill["reason"], remainingKobo?: number, perPaymentKobo?: number): string {
  switch (reason) {
    case "LIMIT_UNVERIFIED":
      return "Finish setup to start paying bills.";
    case "LIMIT_SINGLE":
      return perPaymentKobo !== undefined ? `That is more than your per-payment limit of ${formatKobo(perPaymentKobo)}.` : "That is more than your per-payment limit.";
    case "LIMIT_DAILY":
      return remainingKobo !== undefined
        ? `That would go over your daily limit, which includes money on hold. You can still pay ${formatKobo(remainingKobo)} today.`
        : "That would go over your daily limit, which includes money on hold.";
    case "INSUFFICIENT_FUNDS":
      return "You do not have enough available in your wallet for that bill.";
    default:
      return "That payment was declined.";
  }
}

/**
 * One bill exactly as Java reported it. Paid bills are a printable receipt with the simulated token;
 * pending, failed and declined bills say plainly where the money is.
 */
export function BillOutcome({ bill, why, children }: { bill: Bill; why?: string; children?: ReactNode }) {
  const paid = bill.state === "POSTED";
  const titles: Record<Bill["state"], string> = {
    POSTED: "Bill paid",
    PENDING: "Waiting for the provider",
    FAILED: "The provider couldn’t complete it",
    DECLINED: "Bill payment declined",
  };
  const icon = paid ? "check" : bill.state === "PENDING" ? "bolt" : "close";
  return (
    <article
      aria-labelledby="bill-title"
      className={`mx-auto w-full max-w-[480px] overflow-hidden rounded-[28px] border border-line bg-card shadow-[0_18px_44px_#001e1b1a] ${paid ? "print-receipt" : ""}`}
      data-testid="bill-outcome"
      data-state={bill.state}
    >
      <header className="flex items-center justify-between gap-3 bg-emerald px-6 py-4 text-ivory">
        <span className="flex items-center gap-2 font-heading text-lg font-extrabold tracking-[-0.04em]">
          <Mark inverse className="w-8" /> ZubeKobo
        </span>
        <span className="text-sm text-mist">{paid ? "Simulated receipt" : "Simulated bill payment"}</span>
      </header>
      <div className="px-6 pb-5 pt-7 text-center">
        <span
          className={`mx-auto grid size-14 place-items-center rounded-full ${paid ? "bg-accent text-on-accent" : "bg-soft text-warning"} ${bill.state === "PENDING" ? "animate-shimmer" : ""}`}
        >
          <Icon name={icon} className="size-7" />
        </span>
        <h2 id="bill-title" tabIndex={-1} className="m-0 mt-4 text-2xl" data-testid="bill-title">
          {titles[bill.state]}
        </h2>
        <p className="amount m-0 mt-2 font-body text-[40px] font-bold tracking-[-0.035em]" data-testid="bill-amount">
          {formatKobo(bill.amountKobo)}
        </p>
        <p className="m-0 mt-2 text-[15px] font-semibold text-muted" data-testid="bill-explain">
          {bill.state === "PENDING"
            ? `We’re waiting for confirmation. Don’t pay again. ${formatKobo(bill.amountKobo)} is on hold until the provider answers. It will never be paid twice. This updates by itself.`
            : bill.state === "FAILED"
              ? "Your hold was released and no money left your wallet."
              : bill.state === "DECLINED"
                ? `No money moved. ${why ?? billDeclineText(bill.reason)}`
                : null}
        </p>
      </div>
      {paid && bill.token ? (
        <div className="mx-6 mb-4 rounded-2xl border border-dashed border-line bg-soft p-4 text-center">
          <p className="m-0 text-sm text-muted">Electricity token</p>
          <p className="m-0 mt-1 font-mono text-base font-semibold tracking-[0.05em] sm:text-lg" data-testid="bill-token">
            {bill.token}
          </p>
          <p className="m-0 mt-1 text-xs font-semibold text-warning">Simulated token. It won’t work on a real meter.</p>
        </div>
      ) : null}
      <dl className="m-0 grid border-t border-dashed border-line px-6 py-2 text-[15px]">
        <Row label="Biller">{bill.billerName}</Row>
        <Row label="Meter">
          <span className="font-mono text-[13px]">{bill.meterNumber}</span>
        </Row>
        <Row label="Holder">{bill.holder}</Row>
        <Row label="Date">{formatDateTime(bill.settledAt ?? bill.createdAt)} Lagos time</Row>
        <Row label="Fee">{formatKobo(0)}</Row>
        <Row label="Status">{{ POSTED: "Completed", PENDING: "Pending", FAILED: "Failed · hold released", DECLINED: "Declined" }[bill.state]}</Row>
      </dl>
      <p className="m-0 border-t border-line bg-soft px-6 py-3 text-center text-sm text-muted">Banking simulation · No real money moved</p>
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
