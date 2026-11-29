import type { ReactNode } from "react";

type Props = { title: string; children: ReactNode };

/** The title and one-paragraph lead at the top of each setup step. */
export function StepHeader({ title, children }: Props) {
  return (
    <header className="flex flex-col gap-3">
      <h1 className="font-display text-4xl leading-[1.05] tracking-tight text-ink sm:text-5xl">{title}</h1>
      <p className="max-w-xl text-[15px] leading-relaxed text-ink-soft">{children}</p>
    </header>
  );
}
