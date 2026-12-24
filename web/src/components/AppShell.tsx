import Head from "next/head";
import Link from "next/link";
import type { ReactNode } from "react";
import { Logo } from "./Brand";
import { Button } from "./Button";
import { Icon, type IconName } from "./Icon";
import type { Session } from "@/lib/useSession";

// Screens already in this app use client links. The others are the current, tested full wallet at
// "/", opened at the matching section, until each moves here in a later slice.
export type Destination = { key: string; href: string; label: string; short: string; icon: IconName; inApp: boolean; phone?: false };

export const destinations: Destination[] = [
  { key: "home", href: "/dashboard", label: "Home", short: "Home", icon: "home", inApp: true },
  { key: "send", href: "/send", label: "Send money", short: "Send", icon: "send", inApp: true },
  { key: "bills", href: "/bills", label: "Pay bills", short: "Bills", icon: "bill", inApp: true },
  { key: "savings", href: "/savings", label: "Savings", short: "Save", icon: "save", inApp: true },
  { key: "loans", href: "/loans", label: "Loans", short: "Loans", icon: "loan", inApp: true },
  { key: "statement", href: "/statement", label: "Statement", short: "Activity", icon: "list", inApp: true },
  // Desktop sidebar only; on phones it is reached from Home and Send money (six items fit the bar).
  { key: "verify", href: "/verify", label: "Verification", short: "Verify", icon: "user", inApp: true, phone: false },
  // M4: monthly insights. Desktop sidebar; on phones it is reached from Home.
  { key: "insights", href: "/insights", label: "Insights", short: "Insights", icon: "chart", inApp: true, phone: false },
  // Phase I. On phones it is the shield beside the inbox bell.
  { key: "security", href: "/security", label: "Security", short: "Security", icon: "shield", inApp: true, phone: false },
];

export function visibleDestinations(bills: boolean): Destination[] {
  return destinations.filter((d) => bills || d.key !== "bills");
}

/** A destination link: client navigation inside the app, a plain link to the current wallet. */
export function DestinationLink({ d, className, children }: { d: Destination; className: string; children: ReactNode }) {
  return d.inApp ? (
    <Link href={d.href} className={className}>
      {children}
    </Link>
  ) : (
    <a href={d.href} className={className}>
      {children}
    </a>
  );
}

export function AppShell({ session, current, title, children }: { session: Session; current?: string; title: string; children: ReactNode }) {
  const items = visibleDestinations(session.bills);
  const { me, unread } = session;
  return (
    <>
      <Head>
        <title>{title + " · ZubeKobo"}</title>
      </Head>
      <div className="min-h-dvh lg:grid lg:grid-cols-[264px_1fr]">
        <aside className="no-print hidden border-r border-line bg-card lg:flex lg:flex-col lg:gap-6 lg:px-5 lg:py-6">
          <Logo compact href="/dashboard" />
          <nav aria-label="Wallet">
            <ul className="m-0 grid list-none gap-1 p-0">
              {items.map((d) => (
                <li key={d.key}>
                  {d.key === current ? (
                    <span aria-current="page" className="flex min-h-12 items-center gap-3 rounded-xl bg-soft px-4 font-semibold text-ink">
                      <Icon name={d.icon} /> {d.label}
                    </span>
                  ) : (
                    <DestinationLink d={d} className="flex min-h-12 items-center gap-3 rounded-xl px-4 font-medium text-ink hover:bg-soft">
                      <Icon name={d.icon} /> {d.label}
                    </DestinationLink>
                  )}
                </li>
              ))}
            </ul>
          </nav>
          <p className="m-0 mt-auto text-sm text-muted">Banking simulation · Fictional funds only</p>
        </aside>
        <div className="flex min-w-0 flex-col pb-24 lg:pb-0">
          <header className="no-print flex h-[72px] items-center justify-between gap-3 border-b border-line bg-card/80 px-[5%] lg:px-10">
            <span className="lg:hidden">
              <Logo compact href="/dashboard" />
            </span>
            <span className="hidden lg:block" />
            {me ? (
              <div className="flex items-center gap-2">
                <Link
                  href="/security"
                  className="relative inline-flex size-11 items-center justify-center rounded-full border border-line bg-card lg:hidden"
                  aria-label="Security"
                  aria-current={current === "security" ? "page" : undefined}
                  data-testid="security-link"
                >
                  <Icon name="shield" />
                </Link>
                <Link
                  href="/inbox"
                  className="relative inline-flex size-11 items-center justify-center rounded-full border border-line bg-card"
                  aria-label={unread ? `Inbox, ${unread} new` : "Inbox"}
                  aria-current={current === "inbox" ? "page" : undefined}
                  data-testid="inbox-link"
                >
                  <Icon name="bell" />
                  {unread ? (
                    <span className="absolute -right-1 -top-1 grid min-w-5 place-items-center rounded-full bg-accent px-1 text-xs font-bold text-on-accent" aria-hidden="true">
                      {unread}
                    </span>
                  ) : null}
                </Link>
                <Button variant="outline" size="sm" onClick={session.signOut} disabled={session.leaving} data-signout>
                  {/* Phones: the icon alone keeps the shield, bell and Sign out within 360 px; the words stay for screen readers. */}
                  <Icon name="logout" /> <span className="sr-only sm:not-sr-only">Sign out</span>
                </Button>
              </div>
            ) : null}
          </header>
          <main id="main" className="mx-auto grid w-full max-w-[1080px] gap-6 px-[5%] py-8 lg:px-10 [&>*]:min-w-0">
            {session.phase === "loading" ? <Loading /> : null}
            {session.phase === "offline" ? (
              <section className="rounded-[var(--radius-panel)] border border-line bg-card p-8 text-center">
                <h1 className="m-0 text-3xl">We can’t reach ZubeKobo</h1>
                <p className="mx-auto mt-3 max-w-[42ch] text-muted">Check that the local server is running, then try again. Your wallet is safe.</p>
                <Button className="mt-4" onClick={session.retry}>
                  Try again
                </Button>
              </section>
            ) : null}
            {session.phase === "ready" && me ? children : null}
          </main>
          <p className="no-print m-0 px-[5%] pb-8 text-center text-sm text-muted lg:hidden">Banking simulation · Fictional funds only</p>
        </div>
        <nav aria-label="Wallet" className="no-print fixed inset-x-0 bottom-0 z-30 border-t border-line bg-card lg:hidden">
          <ul className="m-0 grid list-none grid-flow-col p-0">
            {items.filter((d) => d.phone !== false).map((d) => (
              <li key={d.key}>
                {d.key === current ? (
                  <span aria-current="page" className="flex min-h-16 flex-col items-center justify-center gap-0.5 text-xs font-semibold text-emerald">
                    <Icon name={d.icon} /> {d.short}
                  </span>
                ) : (
                  <DestinationLink d={d} className="flex min-h-16 flex-col items-center justify-center gap-0.5 text-xs font-medium text-muted hover:text-ink">
                    <Icon name={d.icon} /> {d.short}
                  </DestinationLink>
                )}
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </>
  );
}

function Loading() {
  return (
    <div className="grid gap-6" role="status" aria-label="Loading your wallet">
      <div className="h-10 w-64 animate-shimmer rounded-xl bg-soft" />
      <div className="grid gap-6 lg:grid-cols-[1.25fr_1fr]">
        <div className="h-56 animate-shimmer rounded-[var(--radius-panel)] bg-soft" />
        <div className="h-56 animate-shimmer rounded-[var(--radius-panel)] bg-soft" />
      </div>
      <span className="sr-only">Loading your wallet…</span>
    </div>
  );
}
