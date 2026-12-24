import { useEffect, useRef, useState } from "react";
import { Mark, Weave } from "./Brand";
import { Button } from "./Button";
import { Icon } from "./Icon";
import { QrCode } from "./Qr";
import { accountQrPayload, formatAccountNumber, shareText } from "@/lib/accountNumber";

/** Copies text; says so only after the copy worked, and offers selectable text when it cannot. */
export function useCopy() {
  const [state, setState] = useState<{ kind: "idle" | "copied" | "blocked"; text: string }>({ kind: "idle", text: "" });
  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setState({ kind: "copied", text });
    } catch {
      setState({ kind: "blocked", text });
    }
  }
  return { state, copy, reset: () => setState({ kind: "idle", text: "" }) };
}

export function CopyFeedback({ state, what }: { state: ReturnType<typeof useCopy>["state"]; what: string }) {
  return (
    <p role="status" className={state.kind === "idle" ? "sr-only" : "m-0 text-sm"} data-testid="copy-status">
      {state.kind === "copied" ? `${what} copied.` : null}
      {state.kind === "blocked" ? (
        <>
          Copy isn’t available here. Select it instead:{" "}
          <span className="select-all font-mono font-semibold" data-testid="copy-fallback">
            {state.text}
          </span>
        </>
      ) : null}
    </p>
  );
}

/**
 * Receive money: a share card with the account name and number, a QR code made on this device and a
 * clear simulation line. Never the balance, tier or anything private. A dialog on wide screens, a
 * bottom sheet on phones; Escape and Close return focus to the button that opened it.
 */
export function ReceiveDialog({ open, onClose, name, number }: { open: boolean; onClose: () => void; name: string; number: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const { state, copy, reset } = useCopy();
  const [shared, setShared] = useState("");

  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (open && !d.open) {
      reset();
      setShared("");
      d.showModal();
    }
    if (!open && d.open) d.close();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  async function share() {
    const text = shareText(name, number);
    if (navigator.share) {
      try {
        await navigator.share({ title: "My ZubeKobo account", text });
        setShared("Shared.");
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return; // cancelled: not an error
      }
    }
    await copy(text);
  }

  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      aria-labelledby="receive-title"
      className="m-auto w-[min(440px,calc(100%-24px))] rounded-[28px] border-0 bg-card p-0 text-ink shadow-[0_24px_64px_#001e1b55] backdrop:bg-[#021a16]/60 max-sm:mb-0 max-sm:w-full max-sm:max-w-none max-sm:rounded-b-none"
      data-testid="receive"
    >
      <div className="p-5 sm:p-6">
        <div className="flex items-center justify-between gap-3">
          <h2 id="receive-title" className="m-0 text-xl">
            Receive money
          </h2>
          <button type="button" onClick={onClose} className="inline-flex size-11 items-center justify-center rounded-full hover:bg-soft" aria-label="Close">
            <Icon name="close" />
          </button>
        </div>
        <p className="m-0 mt-1 text-[15px] text-muted">Share your number or QR.</p>
        <section aria-label="Your account details" className="relative isolate mt-4 overflow-hidden rounded-[24px] bg-emerald p-5 text-ivory" data-testid="share-card">
          <Weave className="pointer-events-none absolute -right-[18%] -top-[30%] -z-10 w-[70%] opacity-25" />
          <div className="flex items-center gap-2 font-heading text-lg font-extrabold tracking-[-0.04em]">
            <Mark inverse className="w-8" /> ZubeKobo
          </div>
          <p className="m-0 mt-4 text-sm text-mist">Account name</p>
          <p className="m-0 text-lg font-semibold" data-testid="share-name">
            {name}
          </p>
          <p className="m-0 mt-3 text-sm text-mist">Account number</p>
          <p className="amount m-0 font-mono text-[26px] font-semibold tracking-[0.04em]" data-testid="share-number">
            {formatAccountNumber(number)}
          </p>
          <div className="mt-4 flex items-end justify-between gap-4">
            <p className="m-0 text-sm font-semibold text-lime">ZubeKobo only · Simulated funds</p>
            <QrCode text={accountQrPayload(number)} label={`QR code for ZubeKobo account ${formatAccountNumber(number)}`} className="size-28 shrink-0 rounded-xl" />
          </div>
        </section>
        <p className="m-0 mt-3 text-sm text-muted">
          Anyone on ZubeKobo can send to this number. It isn’t a real bank account, and it can’t be used to sign in or take money.
        </p>
        <div className="mt-4 flex flex-wrap gap-3">
          <Button onClick={() => copy(number)} data-testid="receive-copy">
            <Icon name="copy" /> Copy number
          </Button>
          <Button variant="outline" onClick={share}>
            <Icon name="send" /> Share details
          </Button>
        </div>
        <div className="mt-3">
          <CopyFeedback state={state} what={state.text === number ? "Account number" : "Account details"} />
          {shared ? (
            <p role="status" className="m-0 text-sm">
              {shared}
            </p>
          ) : null}
        </div>
      </div>
    </dialog>
  );
}
