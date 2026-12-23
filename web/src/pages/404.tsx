import Head from "next/head";
import { LinkButton } from "@/components/Button";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";

export default function NotFound() {
  return (
    <>
      <Head>
        <title>Page not found · ZubeKobo</title>
      </Head>
      <SiteHeader />
      <main id="main" className="mx-auto grid w-full max-w-[1190px] justify-items-start gap-4 px-[5%] py-20">
        <h1 className="m-0 text-[clamp(36px,6vw,56px)] font-extrabold">We couldn’t find that page.</h1>
        <p className="m-0 max-w-[45ch] text-lg text-muted">The link may be old. Your wallet and every kobo in it are safe.</p>
        <LinkButton href="/">Back to the homepage</LinkButton>
      </main>
      <SiteFooter />
    </>
  );
}
