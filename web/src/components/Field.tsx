import { forwardRef, useId, type InputHTMLAttributes, type ReactNode } from "react";

type FieldProps = InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: ReactNode };

/** A labelled input with an optional hint tied to it by aria-describedby. */
export const Field = forwardRef<HTMLInputElement, FieldProps>(function Field({ label, hint, id, className = "", ...rest }, ref) {
  const auto = useId();
  const inputId = id ?? auto;
  const hintId = hint ? inputId + "-hint" : undefined;
  return (
    <div className="grid gap-1.5">
      <label htmlFor={inputId} className="text-[15px] font-semibold text-ink">
        {label}
      </label>
      <input
        ref={ref}
        id={inputId}
        aria-describedby={hintId}
        className={`min-h-12 w-full rounded-[var(--radius-control)] border border-line bg-card px-4 text-base text-ink placeholder:text-muted focus-visible:border-focus ${className}`}
        {...rest}
      />
      {hint ? (
        <p id={hintId} className="m-0 text-sm text-muted">
          {hint}
        </p>
      ) : null}
    </div>
  );
});

/** A large native checkbox with its label; the whole row is a 44 px target. */
export function Check({
  label,
  checked,
  onChange,
  id,
}: {
  label: ReactNode;
  checked: boolean;
  onChange: (value: boolean) => void;
  id: string;
}) {
  return (
    <label htmlFor={id} className="flex min-h-11 cursor-pointer items-start gap-3 py-2 text-[15px] text-ink">
      <input
        id={id}
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-0.5 size-5 shrink-0 accent-[var(--zk-emerald)]"
      />
      <span>{label}</span>
    </label>
  );
}
