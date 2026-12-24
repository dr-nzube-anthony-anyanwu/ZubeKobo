import Link from "next/link";
import type { ReactNode } from "react";
import { Icon, type IconName } from "@/components/Icon";

type Card = { id: string; icon: IconName; title: string; text: string; detail: ReactNode; href: string; action: string };

// Only products that exist. Each action opens the existing page; signed-out visitors are asked to sign in
// first and then land on their own dashboard (no redirect straight into a money action).
const cards: Card[] = [
  {
    id: "payments",
    icon: "send",
    title: "Send and receive",
    text: "Share your ten-digit number or QR code. Check the recipient’s name, pay, and save them for next time.",
    detail: (
      <ul className="m-0 grid gap-1 pl-5">
        <li>Receive with your number or a QR code</li>
        <li>The name is looked up again before you pay</li>
        <li>Saved recipients</li>
        <li>Safe retry: the same request never pays twice</li>
      </ul>
    ),
    href: "/send",
    action: "Open Send",
  },
  {
    id: "bills",
    icon: "bolt",
    title: "Electricity",
    text: "Review your meter and amount. Follow a pending bill until it is paid or the money is released.",
    detail: (
      <p className="m-0">
        <span className="rounded-full bg-[#FFF3E0] px-2 py-0.5 text-sm font-semibold text-warning">Pending</span> Example: we’re waiting for
        confirmation. Don’t pay again. Paid bills have a printable receipt.
      </p>
    ),
    href: "/bills",
    action: "Open Bills",
  },
  {
    id: "savings",
    icon: "save",
    title: "Savings goals",
    text: "Name the goal, follow your progress and move money back when you need it.",
    detail: (
      <>
        <p className="m-0">Example: Laptop · <span className="amount">₦25,000</span> of <span className="amount">₦100,000</span></p>
        <progress className="goal mt-2" value={25} max={100} aria-label="Example laptop goal, 25 percent saved" />
      </>
    ),
    href: "/savings",
    action: "Open Savings",
  },
  {
    id: "loans",
    icon: "loan",
    title: "Loans",
    text: "From Tier 2, explore ₦5,000 to ₦100,000 over one to six months. See every repayment before you accept.",
    detail: <p className="m-0">Example: a simulated loan repaid in two monthly instalments, each with its Lagos due date shown before you decide.</p>,
    href: "/loans",
    action: "Open Loans",
  },
  {
    id: "statements",
    icon: "receipt",
    title: "Statements and receipts",
    text: "Find a payment by date, amount or name, print a receipt or download your statement as a CSV file.",
    detail: <p className="m-0">Follow each payment from review to receipt.</p>,
    href: "/statement",
    action: "Open Statement",
  },
  {
    id: "inbox",
    icon: "bell",
    title: "Inbox",
    text: "Verification updates, security alerts and payment decisions in one place.",
    detail: <p className="m-0">Each message links only to your own item.</p>,
    href: "/inbox",
    action: "Open Inbox",
  },
];

export function Features() {
  return (
    <section id="features" aria-labelledby="features-title" className="mx-auto w-full max-w-[1190px] scroll-mt-4 px-[5%] py-14 md:py-20">
      <p className="m-0 mb-4 text-[13px] font-bold uppercase tracking-[0.13em] text-muted">Inside ZubeKobo</p>
      <h2 id="features-title" className="m-0 max-w-[18ch] text-[clamp(32px,4.1vw,56px)]">
        From the first transfer to the final repayment.
      </h2>
      <ul className="m-0 mt-8 grid list-none gap-4 p-0 sm:grid-cols-2 lg:grid-cols-3">
        {cards.map((c) => (
          <li key={c.id} id={c.id} className="flex scroll-mt-4 flex-col rounded-[20px] border border-line/60 bg-card p-6">
            <span className="grid size-11 place-items-center rounded-2xl bg-soft text-emerald">
              <Icon name={c.icon} />
            </span>
            <h3 className="m-0 mt-4 text-[24px]">{c.title}</h3>
            <p className="mb-0 mt-2 text-muted">{c.text}</p>
            <div className="mt-3 text-[15px] text-ink">{c.detail}</div>
            <Link href={c.href} className="mt-auto inline-flex min-h-11 items-center gap-1 pt-4 font-semibold text-emerald hover:underline">
              {c.action} <Icon name="arrowRight" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
