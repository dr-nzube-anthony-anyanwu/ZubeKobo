import { Logo } from "./Brand";

export function SiteFooter() {
  return (
    <footer className="mx-auto mt-6 flex w-full max-w-[1190px] flex-wrap items-center justify-between gap-x-6 gap-y-3 border-t border-line px-[5%] py-8 text-sm text-muted">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <Logo compact />
        <strong className="font-semibold text-ink">ZubeVision Technologies Ltd</strong>
      </div>
      <p className="m-0">Banking simulation · Fictional funds only</p>
    </footer>
  );
}
