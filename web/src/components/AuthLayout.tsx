import Head from "next/head";
import type { ReactNode } from "react";
import { Logo, Weave } from "./Brand";
import { formatKobo } from "@/lib/money";

/** Split screen: the form on ivory, a calm brand panel beside it on wide screens. */
export function AuthLayout({ title, heading, intro, children }: { title: string; heading: string; intro: ReactNode; children: ReactNode }) {
  return (
    <>
      <Head>
        <title>{title + " · ZubeKobo"}</title>
      </Head>
      <div className="grid min-h-dvh lg:grid-cols-[1fr_0.9fr]">
        <div className="flex flex-col px-[5%] pb-10">
          <header className="flex h-[74px] items-center md:h-[94px]">
            <Logo />
          </header>
          <main id="main" className="mx-auto flex w-full max-w-[440px] flex-1 flex-col justify-center py-6">
            <h1 className="m-0 text-[clamp(34px,6vw,46px)] font-extrabold" tabIndex={-1}>
              {heading}
            </h1>
            <div className="mt-3 text-muted">{intro}</div>
            <div className="mt-7">{children}</div>
          </main>
          <p className="m-0 text-center text-sm text-muted">Banking simulation · Fictional funds only</p>
        </div>
        <aside
          aria-label="About ZubeKobo"
          className="relative isolate hidden overflow-hidden bg-emerald p-12 text-white lg:flex lg:flex-col lg:justify-end"
        >
          <Weave className="absolute -top-[10%] left-0 -z-10 w-[140%] opacity-30" />
          <p className="m-0 font-heading text-[44px] font-extrabold leading-[1.05] tracking-[-0.05em]">
            Every kobo{" "}
            <br />
            accounted for<span className="text-lime">.</span>
          </p>
          <p className="mb-0 mt-5 max-w-[38ch] text-lg text-mist">
            Each new wallet starts with {formatKobo(10_000_000)} in fictional funds, so you can send, pay a bill, save and
            borrow without real money.
          </p>
        </aside>
      </div>
    </>
  );
}
