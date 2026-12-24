import Link from "next/link";
import { useSignedIn } from "@/lib/useSignedIn";
import { Logo } from "./Brand";

type Item = { href: string; label: string; plain?: boolean };

// Every link has a real destination: a section of the homepage or an existing route. No placeholders.
function groups(signedIn: boolean): { title: string; items: Item[] }[] {
  return [
    {
      title: "Explore",
      items: [
        { href: "/#story", label: "One payday in Abuja" },
        { href: "/#payments", label: "Payments & bills" },
        { href: "/#savings", label: "Savings & loans" },
        { href: "/#insights", label: "AI Insights" },
      ],
    },
    {
      title: "Protection",
      items: [
        { href: "/#security", label: "ZubeKobo Shield" },
        { href: "/#security-centre", label: "Security Centre" },
        { href: "/#verify", label: "Verification tiers" },
        { href: "/#faq-camera", label: "Practice data and the camera" },
      ],
    },
    {
      title: "Get started",
      items: [
        ...(signedIn
          ? [{ href: "/dashboard", label: "Go to dashboard" }]
          : [{ href: "/signup", label: "Create account" }, { href: "/login", label: "Sign in" }]),
        { href: "/wallet.html", label: "Try demo", plain: true },
        { href: "/#faq", label: "Common questions" },
      ],
    },
  ];
}

const linkClass = "flex min-h-11 items-center rounded-md text-[15px] text-[#EEF6EF] hover:underline";

export function SiteFooter() {
  const signedIn = useSignedIn();
  return (
    <footer className="mt-6 bg-[#052F29] text-white [&_a:focus-visible]:outline-lime" data-testid="site-footer">
      <div className="mx-auto w-full max-w-[1190px] px-[5%] pb-6 pt-12">
        <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-[1.6fr_1fr_1fr_1fr]">
          <div className="sm:col-span-2 lg:col-span-1">
            <Logo inverse />
            <p className="m-0 mt-3 max-w-[30ch] text-[15px] text-[#B8D1C7]">Every kobo accounted for. Explore payments, savings and insights with fictional funds.</p>
          </div>
          {groups(signedIn).map((g) => (
            <nav key={g.title} aria-label={g.title}>
              <h2 className="m-0 mb-2 font-body text-[13px] font-bold uppercase tracking-[0.12em] text-lime">{g.title}</h2>
              <ul className="m-0 list-none p-0">
                {g.items.map((i) => (
                  <li key={i.href + i.label}>
                    {i.plain ? (
                      <a href={i.href} className={linkClass}>{i.label}</a>
                    ) : (
                      <Link href={i.href} className={linkClass}>{i.label}</Link>
                    )}
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>
        <div className="mt-8 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-t border-[#49746A] pt-5 text-[13px] text-[#C7DDD4]">
          <span>© {new Date().getFullYear()} ZubeVision Technologies Ltd · Banking simulation · No real money moves</span>
          <a href="#top" className="inline-flex min-h-11 items-center font-semibold text-[#EEF6EF] hover:underline">
            Back to top ↑
          </a>
        </div>
      </div>
    </footer>
  );
}
