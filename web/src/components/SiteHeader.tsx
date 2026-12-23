import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Logo } from "./Brand";
import { LinkButton } from "./Button";
import { Icon } from "./Icon";

// Only working destinations: sections of the homepage, sign in and create account.
// Staff Command is deliberately absent; it keeps its own private pages.
const sections = [
  { href: "/#payments", label: "Payments" },
  { href: "/#savings", label: "Savings" },
  { href: "/#loans", label: "Loans" },
];

export function SiteHeader() {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);

  // Escape closes the menu and returns focus to its button.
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
    <header className="relative z-20 mx-auto flex h-[74px] w-full max-w-[1190px] items-center justify-between gap-4 px-[5%] md:h-[94px]">
      <Logo />
      <nav aria-label="Main" className="flex items-center gap-2 md:gap-7">
        <ul className="m-0 hidden list-none items-center gap-7 p-0 text-[15px] font-semibold md:flex">
          {sections.map((s) => (
            <li key={s.href}>
              <Link href={s.href} className="inline-flex min-h-11 items-center rounded-md hover:underline">
                {s.label}
              </Link>
            </li>
          ))}
          <li>
            <Link href="/login" className="inline-flex min-h-11 items-center rounded-md hover:underline">
              Sign in
            </Link>
          </li>
        </ul>
        <span className="hidden min-[400px]:block">
          <LinkButton href="/signup" size="sm" className="whitespace-nowrap">
            Create account
          </LinkButton>
        </span>
        <button
          ref={button}
          type="button"
          className="inline-flex size-11 items-center justify-center rounded-full border border-line bg-card md:hidden"
          aria-expanded={open}
          aria-controls="site-menu"
          onClick={() => setOpen((v) => !v)}
        >
          <Icon name={open ? "close" : "menu"} />
          <span className="sr-only">{open ? "Close menu" : "Open menu"}</span>
        </button>
      </nav>
      <div
        id="site-menu"
        hidden={!open}
        className="absolute inset-x-[5%] top-[70px] rounded-[var(--radius-panel)] border border-line bg-card p-3 shadow-[0_18px_44px_#001e1b26] md:hidden"
      >
        <ul className="m-0 grid list-none gap-1 p-0">
          {[...sections, { href: "/login", label: "Sign in" }, { href: "/signup", label: "Create account" }].map((s) => (
            <li key={s.href}>
              <Link
                href={s.href}
                onClick={() => setOpen(false)}
                className="flex min-h-12 items-center rounded-xl px-4 font-semibold hover:bg-soft"
              >
                {s.label}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </header>
  );
}
