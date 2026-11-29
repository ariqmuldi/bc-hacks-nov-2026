import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/cn";

export type ButtonVariant = "primary" | "brand" | "secondary" | "ghost" | "danger";
export type ButtonSize = "sm" | "md" | "lg";

const VARIANTS: Record<ButtonVariant, string> = {
  primary: "bg-ink text-white hover:bg-ink-2 disabled:bg-faint app:not-disabled:bg-brand-ink app:not-disabled:hover:bg-brand-strong",
  brand: "bg-brand text-white hover:bg-brand-strong disabled:bg-faint app:not-disabled:bg-brand-ink app:not-disabled:hover:bg-brand-strong",
  secondary: "border border-line-strong bg-surface text-ink hover:bg-sunken disabled:text-faint",
  ghost: "text-ink-2 hover:bg-sunken disabled:text-faint",
  danger: "border border-bad/30 bg-surface text-bad hover:bg-bad-soft disabled:text-faint",
};

const SIZES: Record<ButtonSize, string> = {
  sm: "h-8 gap-1.5 rounded-lg px-3 text-[13px]",
  md: "h-10 gap-2 rounded-xl px-4 text-sm",
  lg: "h-12 gap-2 rounded-2xl px-6 text-base",
};

export function buttonClass(variant: ButtonVariant = "primary", size: ButtonSize = "md", className?: string): string {
  return cn(
    "inline-flex shrink-0 items-center justify-center font-medium whitespace-nowrap transition-colors",
    "disabled:cursor-not-allowed [&_svg]:size-4 [&_svg]:shrink-0",
    "app:rounded-full app:pointer-coarse:min-h-11",
    VARIANTS[variant],
    SIZES[size],
    className,
  );
}

type ButtonProps = ComponentProps<"button"> & { variant?: ButtonVariant; size?: ButtonSize };

export function Button({ variant, size, className, type = "button", ...props }: ButtonProps) {
  return <button type={type} className={buttonClass(variant, size, className)} {...props} />;
}

type LinkButtonProps = {
  href: string;
  children: ReactNode;
  variant?: ButtonVariant;
  size?: ButtonSize;
  className?: string;
  /** Opens in a new tab; used for customer-facing pages opened from the dashboard. */
  external?: boolean;
  prefetch?: boolean;
};

export function LinkButton({ href, children, variant, size, className, external, prefetch }: LinkButtonProps) {
  return (
    <Link
      href={href}
      prefetch={prefetch}
      className={buttonClass(variant, size, className)}
      {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
    >
      {children}
    </Link>
  );
}
