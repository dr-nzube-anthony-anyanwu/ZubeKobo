import { forwardRef, useId } from "react";

/**
 * One masked field for a six-digit PIN, with six visual positions. Numeric keyboard on phones, paste
 * and backspace work, only ASCII digits are kept (so a leading zero survives). The value lives in the
 * parent's state only until it is sent or cancelled. The six boxes shrink to fit narrow cards (44 px at most).
 */
export const PinInput = forwardRef<HTMLInputElement, { label: string; value: string; onChange: (v: string) => void; hint?: string; id?: string; autoFocus?: boolean }>(
  function PinInput({ label, value, onChange, hint, id, autoFocus }, ref) {
    const auto = useId();
    const inputId = id ?? auto;
    return (
      <div className="grid gap-2">
        <label htmlFor={inputId} className="text-[15px] font-semibold">
          {label}
        </label>
        <div className="relative w-full max-w-[19.25rem]">
          <input
            ref={ref}
            id={inputId}
            type="password"
            inputMode="numeric"
            autoComplete="off"
            maxLength={6}
            autoFocus={autoFocus}
            value={value}
            onChange={(e) => onChange(e.target.value.replace(/[^0-9]/g, "").slice(0, 6))}
            aria-describedby={hint ? inputId + "-hint" : undefined}
            className="peer absolute inset-0 z-10 w-full cursor-text opacity-0"
            data-testid="pin-input"
          />
          <div className="grid grid-cols-6 gap-1.5 rounded-2xl p-0.5 sm:gap-2 peer-focus-visible:outline peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-focus" aria-hidden="true">
            {Array.from({ length: 6 }, (_, i) => (
              <span
                key={i}
                className={`grid aspect-square w-full place-items-center rounded-xl border text-xl font-bold ${i < value.length ? "border-brand bg-soft" : "border-line bg-card"} ${i === value.length ? "border-brand" : ""}`}
              >
                {i < value.length ? "•" : ""}
              </span>
            ))}
          </div>
        </div>
        {hint ? (
          <p id={inputId + "-hint"} className="m-0 text-sm text-muted">
            {hint}
          </p>
        ) : null}
      </div>
    );
  },
);
