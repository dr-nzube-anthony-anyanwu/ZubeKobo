import { forwardRef } from "react";

export type Tone = "info" | "ok" | "error";

/**
 * One live region per screen. It is always in the page (so screen readers announce changes) and
 * takes focus when a message appears, like the current pages.
 */
export const Status = forwardRef<HTMLParagraphElement, { message: string; tone?: Tone }>(function Status(
  { message, tone = "info" },
  ref,
) {
  const tones: Record<Tone, string> = {
    info: "border-line bg-card text-ink",
    ok: "border-positive/40 bg-soft text-ink",
    error: "border-error/50 bg-card text-error",
  };
  return (
    <p
      ref={ref}
      role="status"
      tabIndex={-1}
      className={message ? `m-0 rounded-[var(--radius-control)] border px-4 py-3 text-[15px] font-medium ${tones[tone]}` : "sr-only"}
    >
      {message}
    </p>
  );
});

/** The quiet simulation notice used at entry points and before sensitive steps. */
export function SimulationNote({ className = "" }: { className?: string }) {
  return (
    <p className={`m-0 text-sm text-muted ${className}`}>
      Explore with sample funds. No real money moves.
    </p>
  );
}
