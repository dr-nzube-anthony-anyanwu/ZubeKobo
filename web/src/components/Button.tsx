import Link from "next/link";
import type { AnchorHTMLAttributes, ButtonHTMLAttributes, ReactNode } from "react";

type Variant = "primary" | "accent" | "outline" | "ghost" | "inverse";
type Size = "md" | "sm";

const variants: Record<Variant, string> = {
  primary: "bg-brand text-on-brand hover:brightness-125",
  accent: "bg-accent text-on-accent hover:brightness-105",
  outline: "border border-line bg-card text-ink hover:border-brand",
  ghost: "text-ink hover:bg-soft",
  inverse: "bg-ivory text-emerald hover:bg-white",
};

// 44 px minimum touch target on every size.
const sizes: Record<Size, string> = {
  md: "min-h-12 px-6 text-base",
  sm: "min-h-11 px-4 text-[15px]",
};

export function buttonClass(variant: Variant = "primary", size: Size = "md", extra = ""): string {
  return `inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-full font-semibold transition duration-200 disabled:cursor-not-allowed disabled:opacity-60 ${variants[variant]} ${sizes[size]} ${extra}`;
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: Size };

export function Button({ variant = "primary", size = "md", className = "", type = "button", ...rest }: ButtonProps) {
  return <button type={type} className={buttonClass(variant, size, className)} {...rest} />;
}

type LinkProps = { href: string; variant?: Variant; size?: Size; className?: string; children: ReactNode };

/** A link inside this app (the /preview base path is added automatically). */
export function LinkButton({ href, variant = "primary", size = "md", className = "", children }: LinkProps) {
  return (
    <Link href={href} className={buttonClass(variant, size, className)}>
      {children}
    </Link>
  );
}

/** A link to a page outside this app, such as the current full wallet at "/". */
export function PlainLinkButton({
  variant = "primary",
  size = "md",
  className = "",
  ...rest
}: AnchorHTMLAttributes<HTMLAnchorElement> & { variant?: Variant; size?: Size }) {
  return <a className={buttonClass(variant, size, className)} {...rest} />;
}
