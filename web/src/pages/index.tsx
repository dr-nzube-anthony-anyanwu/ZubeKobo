import Head from "next/head";
import { useState } from "react";
import Link from "next/link";
import { LinkButton, PlainLinkButton } from "@/components/Button";
import { Icon } from "@/components/Icon";
import { Features } from "@/components/home/Features";
import { Finish } from "@/components/home/Finish";
import { InsightsExample } from "@/components/home/InsightsExample";
import { PhoneHero } from "@/components/home/PhoneHero";
import { Shield } from "@/components/home/Shield";
import { Story } from "@/components/home/Story";
import { VerifyPractice } from "@/components/home/VerifyPractice";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { useSignedIn } from "@/lib/useSignedIn";

// Story v2 ("One payday in Abuja", docs/story). Every figure on this page is an illustrative example from
// lib/story.ts. No customer data, no AI call and no money route is used here.
export default function Home() {
  const [moment, setMoment] = useState(0);
  const signedIn = useSignedIn();
  return (
    <>
      <Head>
        <title>ZubeKobo — Every kobo accounted for.</title>
      </Head>
      <SiteHeader />
      <main id="main">
        <section aria-labelledby="hero-title" className="mx-auto grid w-full max-w-[1190px] items-center gap-8 px-[5%] pb-14 pt-4 md:grid-cols-[1fr_1fr] md:gap-[5%] md:pb-20 md:pt-8">
          <div className="min-w-0">
            <p className="m-0 mb-4 text-[13px] font-bold uppercase tracking-[0.13em] text-muted">One payday in Abuja</p>
            <h1 id="hero-title" className="m-0 text-[clamp(44px,10.6vw,67px)] font-extrabold tracking-[-0.055em] md:text-[clamp(54px,6vw,84px)]">
              Every kobo{" "}
              <br />
              accounted for<span className="text-[#689510]">.</span>
            </h1>
            <p className="mb-7 mt-6 max-w-[44ch] text-lg leading-relaxed text-muted md:text-xl">
              Keep the lights on, save for a laptop and see what’s left. ZubeKobo brings your payments, savings and AI insights into one clear view.
            </p>
            <div className="flex flex-wrap items-center gap-3" data-testid="hero-actions">
              {signedIn ? (
                <LinkButton href="/dashboard">Go to dashboard <Icon name="arrowRight" /></LinkButton>
              ) : (
                <LinkButton href="/signup">Create account <Icon name="arrowRight" /></LinkButton>
              )}
              <PlainLinkButton href="/wallet.html" variant="outline">Try demo</PlainLinkButton>
              <a href="#story" className="inline-flex min-h-11 items-center gap-1 font-semibold underline underline-offset-4">
                Follow a payday <Icon name="arrowDown" />
              </a>
            </div>
            {signedIn ? null : (
              <p className="m-0 mt-4 text-[15px]">
                Already have an account?{" "}
                <Link href="/login" className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4">Sign in</Link>
              </p>
            )}
            <p className="m-0 mt-1 text-sm text-muted">Explore with fictional funds. No real money moves.</p>
          </div>
          <PhoneHero />
        </section>

        <Story moment={moment} onSelect={setMoment} />
        <Features />
        <InsightsExample />
        <Shield onShowHold={() => setMoment(3)} />
        <VerifyPractice />
        <Finish />
      </main>
      <SiteFooter />
    </>
  );
}
