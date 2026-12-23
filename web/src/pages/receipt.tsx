import { useRouter } from "next/router";
import { useCallback, useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { Button, LinkButton } from "@/components/Button";
import { Icon } from "@/components/Icon";
import { Receipt } from "@/components/Receipt";
import { call, type Receipt as ReceiptData } from "@/lib/api";
import { useSession } from "@/lib/useSession";

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Reopens one transfer receipt. Java returns it only to the sender or the recipient. */
export default function ReceiptPage() {
  const router = useRouter();
  const [receipt, setReceipt] = useState<ReceiptData | null>(null);
  const [missing, setMissing] = useState(false);
  const session = useSession();
  const id = typeof router.query.id === "string" ? router.query.id : "";

  const load = useCallback(async () => {
    if (!router.isReady || session.phase !== "ready") return;
    if (!ID.test(id)) {
      setMissing(true);
      return;
    }
    const result = await call<ReceiptData>(`payments/${id.toLowerCase()}`).catch(() => null);
    if (result?.status === 401) return session.ended();
    if (result?.status === 200 && result.data) setReceipt(result.data);
    else setMissing(true);
  }, [router.isReady, id, session]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <AppShell session={session} title="Receipt">
      {missing ? (
        <section className="rounded-[var(--radius-panel)] border border-line bg-card p-8 text-center" data-testid="receipt-missing">
          <h1 className="m-0 text-3xl">We couldn’t find that receipt</h1>
          <p className="mx-auto mt-3 max-w-[42ch] text-muted">Receipts open only for the person who sent or received the money. Check your recent transfers.</p>
          <LinkButton href="/send" className="mt-4">
            Recent transfers
          </LinkButton>
        </section>
      ) : receipt ? (
        <>
          <h1 className="sr-only">Receipt</h1>
          <Receipt receipt={receipt}>
            <LinkButton href="/dashboard">Done</LinkButton>
            <Button variant="outline" onClick={() => window.print()}>
              <Icon name="receipt" /> Print receipt
            </Button>
          </Receipt>
        </>
      ) : (
        <p className="mx-auto h-64 w-full max-w-[480px] animate-shimmer rounded-[28px] bg-soft" aria-label="Loading receipt" />
      )}
    </AppShell>
  );
}
