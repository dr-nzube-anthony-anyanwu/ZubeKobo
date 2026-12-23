import Head from "next/head";
import { Weave } from "@/components/Brand";
import { LinkButton, PlainLinkButton } from "@/components/Button";
import { Icon, type IconName } from "@/components/Icon";
import { PaydayStory } from "@/components/PaydayStory";
import { SampleWallet } from "@/components/SampleWallet";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { SimulationNote } from "@/components/Status";

// Each card answers the next question a customer has after payday (ZubeKobo-Brand.md).
const features: { id?: string; icon: IconName; question: string; title: string; text: string }[] = [
  {
    icon: "search",
    question: "Where did it go?",
    title: "Find the full story",
    text: "Choose a date range and follow each payment from the statement to its receipt. Print it or download it.",
  },
  {
    id: "payments",
    icon: "send",
    question: "Did it reach them?",
    title: "Send with confidence",
    text: "Review the name before you send. Find the reference again in Activity whenever you need it.",
  },
  {
    icon: "bolt",
    question: "Did the electricity payment go through?",
    title: "Keep the lights on",
    text: "Follow an electricity payment to its final status. If it’s still pending, check here before trying again.",
  },
  {
    id: "savings",
    icon: "save",
    question: "How close am I?",
    title: "Give savings a name",
    text: "Choose a goal, set a target and watch each contribution bring it closer.",
  },
  {
    id: "loans",
    icon: "loan",
    question: "What do I owe?",
    title: "See what’s due",
    text: "Check the full repayment schedule before you accept a simulated loan, then track what’s left.",
  },
  {
    icon: "shield",
    question: "Can I send more today?",
    title: "Know your limits",
    text: "See how much you can send today and take the next verification step with sample details.",
  },
];

export default function Home() {
  return (
    <>
      <Head>
        <title>ZubeKobo — Every kobo accounted for.</title>
      </Head>
      <SiteHeader />
      <main id="main" className="mx-auto w-full max-w-[1190px] px-[5%]">
        <section aria-labelledby="hero-title" className="grid items-center gap-8 pb-14 pt-6 md:grid-cols-[1.1fr_1fr] md:gap-[5%] md:pb-20 md:pt-12">
          <div className="animate-rise">
            <h1 id="hero-title" className="m-0 text-[clamp(44px,10.6vw,67px)] font-extrabold tracking-[-0.055em] md:text-[clamp(54px,6vw,79px)]">
              Every kobo{" "}
              <br />
              accounted for<span className="text-[#689510]">.</span>
            </h1>
            <p className="mb-8 mt-6 max-w-[45ch] text-lg leading-relaxed text-muted md:text-xl">
              Pay for electricity, put money towards a new laptop and see what’s left for the rest of the month.
            </p>
            <div className="flex flex-wrap gap-3">
              <LinkButton href="/signup">Create account</LinkButton>
              <PlainLinkButton href="/wallet.html" variant="outline">
                Explore a wallet
              </PlainLinkButton>
            </div>
            <SimulationNote className="mt-4" />
          </div>
          <SampleWallet />
        </section>

        <PaydayStory />

        <section id="features" aria-labelledby="features-title" className="scroll-mt-6 py-12 md:py-16">
          <h2 id="features-title" className="m-0 max-w-[16ch] text-[clamp(32px,4.1vw,56px)]">
            From payday to the next plan.
          </h2>
          <ul className="m-0 mt-8 grid list-none gap-4 p-0 sm:grid-cols-2 lg:grid-cols-3">
            {features.map((f) => (
              <li key={f.title} id={f.id} className="scroll-mt-6 rounded-[20px] border border-line/60 bg-card p-6">
                <span className="grid size-11 place-items-center rounded-2xl bg-soft text-emerald">
                  <Icon name={f.icon} />
                </span>
                <p className="m-0 mt-4 text-sm font-semibold text-muted">{f.question}</p>
                <h3 className="m-0 mt-1 text-[25px]">{f.title}</h3>
                <p className="mb-0 mt-3 text-base text-muted">{f.text}</p>
              </li>
            ))}
          </ul>
        </section>

        <section id="about" aria-labelledby="about-title" className="relative isolate overflow-hidden rounded-[28px] bg-emerald p-6 text-white sm:p-11">
          <Weave className="absolute -right-[10%] bottom-0 -z-10 w-[60%] opacity-25 max-sm:hidden" />
          <h2 id="about-title" className="m-0 text-[clamp(32px,4.1vw,56px)]">
            Why ZubeKobo?
          </h2>
          <p className="mt-5 max-w-[60ch] text-lg text-mist">
            Zube comes from our founder’s name, Nzubechukwu. Kobo is the smallest unit of the naira. Together they describe a
            simple promise. You should be able to follow your money down to the last kobo.
          </p>
        </section>

        <section aria-labelledby="close-title" className="py-14 text-center md:py-20">
          <h2 id="close-title" className="m-0 text-[clamp(32px,4.1vw,56px)]">
            What would you set aside first?
          </h2>
          <p className="mx-auto mt-4 max-w-[45ch] text-lg text-muted">
            Start with a goal and see how your next payment fits around it.
          </p>
          <div className="mt-7 flex flex-wrap justify-center gap-3">
            <LinkButton href="/signup">
              Create account <Icon name="arrowRight" />
            </LinkButton>
            <LinkButton href="/login" variant="outline">
              Sign in
            </LinkButton>
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
