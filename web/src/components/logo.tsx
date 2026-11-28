import Link from "next/link";
import { cn } from "@/lib/cn";

type Props = { className?: string; href?: string | null; tone?: "ink" | "white" };

/** The Loop mark: a ring that closes on itself, with a stamp dot. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true" className={cn("size-7", className)}>
      <rect width="32" height="32" rx="9" fill="var(--color-brand)" />
      <path
        d="M21.5 10.2a8 8 0 1 0 2.4 6.6"
        fill="none"
        stroke="#ffffff"
        strokeWidth="3.2"
        strokeLinecap="round"
      />
      <circle cx="23.2" cy="11.4" r="2.6" fill="#ffffff" />
    </svg>
  );
}

export function Logo({ className, href = "/", tone = "ink" }: Props) {
  const content = (
    <span className={cn("inline-flex items-center gap-2", className)}>
      <LogoMark />
      <span className={cn("text-lg font-semibold tracking-tight", tone === "white" ? "text-white" : "text-ink")}>
        Loop
      </span>
    </span>
  );
  if (!href) return content;
  return (
    <Link href={href} aria-label="Loop home" className="inline-flex rounded-lg">
      {content}
    </Link>
  );
}
