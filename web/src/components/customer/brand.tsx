import Image from "next/image";
import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { LogoMark } from "@/components/logo";
import { cn } from "@/lib/cn";
import type { CardDesign } from "@/lib/db/json-types";

/** A business's colors as CSS variables, for one `style` attribute on a wrapper. */
export function brandVars(design: CardDesign): CSSProperties {
  return {
    "--brand-bg": design.backgroundColor,
    "--brand-fg": design.foregroundColor,
    "--brand-label": design.labelColor,
    "--brand-accent": design.accentColor,
  } as CSSProperties;
}

/** The business's logo, or its monogram when it hasn't uploaded one. */
export function BrandMark({ design, name, className }: { design: CardDesign; name: string; className?: string }) {
  if (design.logoDataUrl) {
    return (
      <Image
        src={design.logoDataUrl}
        alt={`${name} logo`}
        width={56}
        height={56}
        unoptimized
        className={cn("size-14 shrink-0 rounded-full bg-white/10 object-cover", className)}
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex size-14 shrink-0 items-center justify-center rounded-full bg-[var(--brand-accent)] text-lg font-bold tracking-tight text-[var(--brand-bg)]",
        className,
      )}
    >
      {design.logoText.slice(0, 3)}
    </span>
  );
}

type ShellProps = {
  design: CardDesign;
  /** The colored band at the top: who this is and the headline. */
  header: ReactNode;
  children: ReactNode;
  /** Hides the "Powered by Loop" footer on screens that must stay minimal. */
  bare?: boolean;
};

/**
 * Frame for every customer screen: a band in the business's colors, with the content
 * overlapping its lower edge. Built for one-handed use on a phone.
 */
export function CustomerShell({ design, header, children, bare }: ShellProps) {
  return (
    <div style={brandVars(design)} className="flex min-h-dvh flex-col bg-canvas">
      <header className="rounded-b-[36px] bg-[var(--brand-bg)] px-6 pt-10 pb-20 text-[var(--brand-fg)]">
        <div className="mx-auto w-full max-w-md">{header}</div>
      </header>
      <main className="mx-auto -mt-12 flex w-full max-w-md flex-1 flex-col gap-4 px-5 pb-8">{children}</main>
      {bare ? null : <PoweredBy />}
    </div>
  );
}

export function PoweredBy() {
  return (
    <footer className="no-print mx-auto flex w-full max-w-md items-center justify-between gap-3 px-5 pb-8 text-[13px] text-muted">
      <Link href="/app" className="inline-flex items-center gap-1.5 hover:text-ink">
        <LogoMark className="size-5" />
        Powered by Loop
      </Link>
      <span className="flex gap-4">
        <Link href="/wallet" className="hover:text-ink">
          My cards
        </Link>
        <Link href="/privacy" className="hover:text-ink">
          Privacy
        </Link>
      </span>
    </footer>
  );
}

/** White panel used for every block under the header. */
export function Panel({ children, className, id }: { children: ReactNode; className?: string; id?: string }) {
  return (
    <section id={id} className={cn("rounded-3xl border border-line bg-surface p-5 shadow-card", className)}>
      {children}
    </section>
  );
}

type MessageProps = {
  design: CardDesign;
  icon: ReactNode;
  title: string;
  body: ReactNode;
  children?: ReactNode;
};

/** A full customer screen that only needs to say one thing (not found, not live, left the program). */
export function MessageScreen({ design, icon, title, body, children }: MessageProps) {
  return (
    <CustomerShell
      design={design}
      header={
        <div className="flex flex-col items-start gap-4">
          <span className="flex size-12 items-center justify-center rounded-2xl bg-[var(--brand-fg)]/15 [&_svg]:size-6">
            {icon}
          </span>
          <h1 className="text-3xl leading-tight font-semibold tracking-tight">{title}</h1>
        </div>
      }
    >
      <Panel>
        <div className="text-[15px] leading-relaxed text-ink-2">{body}</div>
        {children ? <div className="mt-4 flex flex-col gap-2">{children}</div> : null}
      </Panel>
    </CustomerShell>
  );
}

/** Neutral Loop colors for screens that don't belong to one business. */
export const LOOP_DESIGN: CardDesign = {
  backgroundColor: "#16171C",
  foregroundColor: "#FFFFFF",
  labelColor: "#A7ABB7",
  accentColor: "#FF5A30",
  stampIcon: "star",
  logoText: "L",
  logoDataUrl: null,
  heroDataUrl: null,
  programName: "Loop",
  rewardLine: "",
};
