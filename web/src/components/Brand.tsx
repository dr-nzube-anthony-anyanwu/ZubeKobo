import Link from "next/link";

/** The ZK monogram from ZubeKobo-Brand/assets/mark.svg. Decorative unless a label is given. */
export function Mark({ inverse = false, className = "w-10" }: { inverse?: boolean; className?: string }) {
  return (
    <svg viewBox="0 0 100 64" className={className} aria-hidden="true" focusable="false">
      <path fill={inverse ? "#FAF8F2" : "#063F36"} d="M15 1H69L30 47H49L60 62H0L39 16H4Z" />
      <path fill={inverse ? "#C1F446" : "#9BD91F"} d="M78 1H98L71 33L93 62H71L50 33Z" />
    </svg>
  );
}

/** Mark beside live text, as the brand guide recommends for consistent browser rendering. */
export function Logo({ inverse = false, href = "/", compact = false }: { inverse?: boolean; href?: string; compact?: boolean }) {
  return (
    <Link
      href={href}
      className={`inline-flex min-h-11 items-center gap-2 rounded-lg font-heading font-extrabold tracking-[-0.045em] ${
        compact ? "text-[21px]" : "text-[21px] sm:text-[26px]"
      } ${inverse ? "text-ivory" : "text-emerald"}`}
    >
      <Mark inverse={inverse} className={compact ? "w-8" : "w-8 sm:w-10"} />
      <span>ZubeKobo</span>
    </Link>
  );
}

/** Original woven linework (assets/weave.svg). Decoration only: never place it behind figures. */
export function Weave({ className = "" }: { className?: string }) {
  const rows = [76, 84, 92, 100, 108, 116, 124];
  return (
    <svg viewBox="0 0 240 122" className={className} aria-hidden="true" focusable="false" preserveAspectRatio="xMidYMid slice">
      <g fill="none" strokeWidth="2">
        <path stroke="#C1F446" d="M0 68L60 26L120 68L180 26L240 68" />
        {rows.map((y) => (
          <path key={y} stroke="#479672" d={`M0 ${y}L60 ${y - 42}L120 ${y}L180 ${y - 42}L240 ${y}`} />
        ))}
      </g>
    </svg>
  );
}
