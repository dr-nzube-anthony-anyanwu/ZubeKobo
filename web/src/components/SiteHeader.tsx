import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useSignedIn } from "@/lib/useSignedIn";
import { Logo } from "./Brand";
import { LinkButton } from "./Button";
import { Icon } from "./Icon";

// Only working destinations: sections of the homepage and the existing account routes.
// Staff Command is deliberately absent; it keeps its own private pages.
export const sections = [
  { href: "/#story", label: "Payday" },
  { href: "/#payments", label: "Payments" },
  { href: "/#savings", label: "Savings & loans" },
  { href: "/#insights", label: "AI Insights" },
  { href: "/#security", label: "Security" },
  { href: "/#verify", label: "Verify" },
];

/** Sign in and Create account, or Go to dashboard for a signed-in customer. Never inside a menu. */
export function AccountActions({ signedIn, size = "sm", className = "" }: { signedIn: boolean; size?: "sm" | "md"; className?: string }) {
  if (signedIn) {
    return (
      <div className={`flex flex-wrap items-center gap-2 ${className}`} data-testid="account-actions">
        <LinkButton href="/dashboard" size={size}>Go to dashboard</LinkButton>
      </div>
    );
  }
  return (
    <div className={`flex flex-wrap items-center gap-2 ${className}`} data-testid="account-actions">
      <LinkButton href="/login" variant="outline" size={size}>Sign in</LinkButton>
      <LinkButton href="/signup" size={size}>Create account</LinkButton>
    </div>
  );
}

export function SiteHeader() {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const signedIn = useSignedIn();

  // Escape closes the section menu and returns focus to its button.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        button.current?.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <header id="top" className="relative z-20 mx-auto flex w-full max-w-[1190px] flex-wrap items-center gap-x-4 gap-y-2 px-[5%] py-3 md:py-5" data-testid="site-header">
      <Logo />
      <nav aria-label="Sections" className="ml-auto flex items-center xl:ml-6">
        <ul className="m-0 hidden list-none items-center gap-6 p-0 text-[15px] font-semibold xl:flex">
          {sections.map((s) => (
            <li key={s.href}>
              <Link href={s.href} className="inline-flex min-h-11 items-center rounded-md hover:underline">
                {s.label}
              </Link>
            </li>
          ))}
        </ul>
        <button
          ref={button}
          type="button"
          className="inline-flex min-h-11 items-center gap-2 rounded-full border border-line bg-card px-4 text-[15px] font-semibold xl:hidden"
          aria-expanded={open}
          aria-controls="site-menu"
          onClick={() => setOpen((v) => !v)}
        >
          <Icon name={open ? "close" : "menu"} />
          Explore
        </button>
      </nav>
      {/* Account entry stays visible at every width; on narrow phones it wraps to its own row. */}
      <AccountActions signedIn={signedIn} className="max-sm:w-full max-sm:justify-end xl:ml-auto" />
      <div
        id="site-menu"
        hidden={!open}
        className="absolute inset-x-[5%] top-full z-30 rounded-[var(--radius-panel)] border border-line bg-card p-3 shadow-[0_18px_44px_#001e1b26] xl:hidden"
      >
        <ul className="m-0 grid list-none gap-1 p-0">
          {sections.map((s) => (
            <li key={s.href}>
              <Link href={s.href} onClick={() => setOpen(false)} className="flex min-h-12 items-center rounded-xl px-4 font-semibold hover:bg-soft">
                {s.label}
              </Link>
            </li>
          ))}
          <li>
            <a href="/wallet.html" className="flex min-h-12 items-center rounded-xl px-4 font-semibold hover:bg-soft">
              Try demo
            </a>
          </li>
        </ul>
      </div>
    </header>
  );
}
