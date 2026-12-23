import type { ReactNode } from "react";
import { Logo } from "./Brand";
import { Icon, type IconName } from "./Icon";

// Home is this screen. The other destinations are the current, tested full wallet at "/", opened at
// the matching section, until each moves to this app in a later slice.
export type Destination = { href: string; label: string; short: string; icon: IconName };

export const destinations: Destination[] = [
  { href: "/#send", label: "Send money", short: "Send", icon: "send" },
  { href: "/#bills", label: "Pay bills", short: "Bills", icon: "bill" },
  { href: "/#savings", label: "Savings", short: "Save", icon: "save" },
  { href: "/#loans", label: "Loans", short: "Loans", icon: "loan" },
  { href: "/#statement", label: "Statement", short: "Activity", icon: "list" },
];

export function AppShell({
  children,
  bills,
  top,
}: {
  children: ReactNode;
  bills: boolean;
  top: ReactNode;
}) {
  const items = destinations.filter((d) => bills || d.href !== "/#bills");
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[264px_1fr]">
      <aside className="hidden border-r border-line bg-card lg:flex lg:flex-col lg:gap-6 lg:px-5 lg:py-6">
        <Logo compact href="/dashboard" />
        <nav aria-label="Wallet">
          <ul className="m-0 grid list-none gap-1 p-0">
            <li>
              <span aria-current="page" className="flex min-h-12 items-center gap-3 rounded-xl bg-soft px-4 font-semibold text-ink">
                <Icon name="home" /> Home
              </span>
            </li>
            {items.map((d) => (
              <li key={d.href}>
                <a href={d.href} className="flex min-h-12 items-center gap-3 rounded-xl px-4 font-medium text-ink hover:bg-soft">
                  <Icon name={d.icon} /> {d.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <p className="m-0 mt-auto text-sm text-muted">Banking simulation · Fictional funds only</p>
      </aside>
      <div className="flex min-w-0 flex-col pb-24 lg:pb-0">
        <header className="flex h-[72px] items-center justify-between gap-3 border-b border-line bg-card/80 px-[5%] lg:px-10">
          <span className="lg:hidden">
            <Logo compact href="/dashboard" />
          </span>
          <span className="hidden lg:block" />
          <div className="flex items-center gap-2">{top}</div>
        </header>
        {children}
        <p className="m-0 px-[5%] pb-8 text-center text-sm text-muted lg:hidden">Banking simulation · Fictional funds only</p>
      </div>
      <nav aria-label="Wallet" className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-card lg:hidden">
        <ul className="m-0 grid list-none grid-flow-col p-0">
          <li>
            <span aria-current="page" className="flex min-h-16 flex-col items-center justify-center gap-0.5 text-xs font-semibold text-emerald">
              <Icon name="home" /> Home
            </span>
          </li>
          {items.map((d) => (
            <li key={d.href}>
              <a href={d.href} className="flex min-h-16 flex-col items-center justify-center gap-0.5 text-xs font-medium text-muted hover:text-ink">
                <Icon name={d.icon} /> {d.short}
              </a>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}
