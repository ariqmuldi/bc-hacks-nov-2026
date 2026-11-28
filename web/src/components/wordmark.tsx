import Link from "next/link";
import { cn } from "@/lib/utils";
import { APP_NAME } from "@/types/domain";

type Props = { href?: string; className?: string; tone?: "ink" | "paper" };

export function Wordmark({ href = "/", className, tone = "ink" }: Props) {
  return (
    <Link
      href={href}
      className={cn(
        "inline-flex items-center gap-2 font-display text-2xl leading-none tracking-tight",
        tone === "ink" ? "text-ink" : "text-paper",
        className,
      )}
    >
      <span className="grid size-6 grid-cols-2 gap-0.5 rounded-md bg-ink p-1" aria-hidden>
        <span className="rounded-[2px] bg-paper/35" />
        <span className="rounded-[2px] bg-lime" />
        <span className="rounded-[2px] bg-paper/35" />
        <span className="rounded-[2px] bg-paper/35" />
      </span>
      {APP_NAME}
    </Link>
  );
}
