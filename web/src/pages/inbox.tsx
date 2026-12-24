import Link from "next/link";
import { useCallback, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/Button";
import { Icon, type IconName } from "@/components/Icon";
import { Status } from "@/components/Status";
import { call, type Inbox, type Me } from "@/lib/api";
import { formatDateTime, formatKobo } from "@/lib/money";
import { useSession } from "@/lib/useSession";
import { useStatus } from "@/lib/useStatus";
import { eventWords } from "@/lib/approval";

type Message = Inbox["items"][number];

const tierNames: Record<string, string> = { TIER_1: "Tier 1 · Basic", TIER_2: "Tier 2 · Plus", TIER_3: "Tier 3 · Enhanced" };
const reasonText: Record<string, string> = {
  NAME_MISMATCH: "the sample name does not match your profile",
  DOCUMENT_EXPIRED: "the sample document has expired",
  POOR_QUALITY: "the sample selfie is too dark",
  STALE_DOCUMENT: "the sample bill is more than three months old",
  ADDRESS_MISMATCH: "the bill is for a different address",
  STALE_APPLICATION: "your tier changed while it was waiting",
};

// Plain words, an icon and where to look next, for each kind of message (the same facts as the current pages).
function describe(m: Message): { text: string; icon: IconName; href: string; action: string } {
  const amount = m.amountKobo ? formatKobo(m.amountKobo) : "";
  const parts = (m.detail ?? "").split(" · ");
  // Phase I security alerts (source SECURITY). Checked first: their kinds can share names with Verify's.
  if (m.source === "SECURITY") {
    const words = eventWords[m.kind] ?? "Security update";
    return { text: m.detail ? `${words} · ${m.detail}` : words, icon: "shield", href: "/security", action: "Open Security" };
  }
  switch (m.kind) {
    case "TRANSFER_RECEIVED":
      return { text: `You received ${amount}${m.detail ? ` · ${m.detail}` : ""}`, icon: "arrowDown", href: "/statement", action: "View statement" };
    case "BILL_PAID":
      return { text: `Your electricity payment of ${amount} is complete${m.detail ? ` · ${m.detail}` : ""}`, icon: "bolt", href: "/bills", action: "View receipt" };
    case "BILL_FAILED":
      return { text: `Bill payment failed · ${amount} returned to your wallet${m.detail ? ` · ${m.detail}` : ""}`, icon: "bolt", href: "/bills", action: "View bills" };
    case "APPROVED":
      return { text: `Verification approved · you are now ${tierNames[parts[0] ?? ""] ?? parts[0]}`, icon: "shield", href: "/verify", action: "View limits" };
    case "REJECTED":
      return { text: `Verification not approved · ${reasonText[parts[1] ?? ""] ?? "please try another sample"}`, icon: "shield", href: "/verify", action: "Try again" };
    case "LOAN_DUE":
      return { text: `Loan repayment of ${amount} due soon${m.detail ? ` · ${m.detail}` : ""}`, icon: "loan", href: "/loans", action: "View schedule" };
    case "LOAN_OVERDUE":
      return { text: `Loan repayment of ${amount} is overdue${m.detail ? ` · ${m.detail}` : ""}`, icon: "loan", href: "/loans", action: "Repay" };
    default:
      return { text: m.kind, icon: "bell", href: "/dashboard", action: "Home" };
  }
}

export default function InboxPage() {
  const status = useStatus();
  const [inbox, setInbox] = useState<Inbox | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async (_me: Me, isCurrent: () => boolean) => {
    const r = await call<Inbox>("inbox");
    if (isCurrent() && r.status === 200) setInbox(r.data);
  }, []);
  const session = useSession(load);

  async function read(id: string | null) {
    if (busy) return;
    setBusy(id ?? "all");
    try {
      const result = await call(id ? `inbox/${id}/read` : "inbox/read-all", { method: "POST", csrf: session.csrf.current }).catch(() => null);
      if (result?.status === 401) return session.ended();
      if (!result || result.status >= 400) status.say("We couldn’t update that right now. Please try again.");
      else if (!id) status.say("All messages marked as read.", "ok");
      await session.refresh();
    } finally {
      setBusy(null);
    }
  }

  const count = inbox ? inbox.items.length + inbox.reminders.length : 0;

  return (
    <AppShell session={session} current="inbox" title="Inbox">
      <div className="animate-rise flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="m-0 text-[clamp(30px,4vw,42px)] font-extrabold">Inbox</h1>
          <p className="m-0 mt-2 text-lg text-muted">
            {inbox ? (inbox.unread ? `${inbox.unread} unread ${inbox.unread === 1 ? "message" : "messages"}` : "You’re all caught up.") : " "}{" "}
            Follow each payment from review to receipt.
          </p>
        </div>
        {inbox?.unread ? (
          <Button size="sm" variant="outline" onClick={() => read(null)} disabled={busy !== null} data-testid="read-all">
            Mark all as read
          </Button>
        ) : null}
      </div>
      <Status ref={status.ref} message={status.message} tone={status.tone} />

      {!inbox ? (
        <p className="m-0 h-40 animate-shimmer rounded-[var(--radius-panel)] bg-soft" aria-label="Loading" />
      ) : count === 0 ? (
        <p className="m-0 rounded-[var(--radius-panel)] border border-dashed border-line bg-card p-6 text-muted" data-testid="inbox-empty">
          No messages yet. Money you receive, bill results, verification decisions and loan reminders appear here.
        </p>
      ) : (
        <>
          {inbox.reminders.length ? (
            <section aria-labelledby="reminders-title" className="grid gap-3">
              <h2 id="reminders-title" className="m-0 text-xl">
                Reminders
              </h2>
              <ul className="m-0 grid list-none gap-3 p-0" data-testid="reminders">
                {inbox.reminders.map((m, i) => (
                  <Row key={`r${i}`} message={m} />
                ))}
              </ul>
            </section>
          ) : null}
          {inbox.items.length ? (
            <section aria-labelledby="messages-title" className="grid gap-3">
              <h2 id="messages-title" className="m-0 text-xl">
                Messages
              </h2>
              <ul className="m-0 grid list-none gap-3 p-0" data-testid="messages">
                {inbox.items.map((m) => (
                  <Row key={m.id ?? m.at} message={m} onRead={m.id && !m.read ? () => read(m.id) : undefined} busy={busy === m.id} />
                ))}
              </ul>
            </section>
          ) : null}
        </>
      )}
    </AppShell>
  );
}

function Row({ message, onRead, busy }: { message: Message; onRead?: () => void; busy?: boolean }) {
  const d = describe(message);
  const unread = !message.read && message.id !== null;
  return (
    <li
      className={`flex flex-wrap items-start gap-4 rounded-2xl border p-4 ${unread ? "border-brand/40 bg-card" : "border-line bg-card/60"}`}
      data-testid="message"
      data-kind={message.kind}
      data-read={String(message.read)}
    >
      <span className={`grid size-10 shrink-0 place-items-center rounded-xl ${unread ? "bg-accent text-on-accent" : "bg-soft text-emerald"}`}>
        <Icon name={d.icon} />
      </span>
      <div className="min-w-[13rem] flex-1">
        <p className={`m-0 ${unread ? "font-semibold" : ""}`}>
          {unread ? <span className="sr-only">Unread: </span> : null}
          {d.text}
        </p>
        <p className="m-0 mt-1 text-sm text-muted">
          {formatDateTime(message.at)} ·{" "}
          <Link href={d.href} className="font-semibold text-ink underline underline-offset-4">
            {d.action}
          </Link>
        </p>
      </div>
      {onRead ? (
        <Button size="sm" variant="ghost" onClick={onRead} disabled={busy} className="ml-auto">
          Mark as read
        </Button>
      ) : null}
    </li>
  );
}
