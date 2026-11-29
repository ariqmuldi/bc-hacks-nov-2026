import Image from "next/image";
import type { CSSProperties, ReactNode } from "react";
import { cn } from "@/lib/cn";
import type { CardDesign } from "@/lib/db/json-types";
import { StampIcon } from "./stamp-icon";

export type WalletCardProps = {
  design: CardDesign;
  businessName: string;
  stamps: number;
  stampsRequired: number;
  rewardTitle: string;
  rewardsAvailable?: number;
  /** Text in the card's offer area (the field whose change notifies the lock screen). */
  message?: string | null;
  /** Rendered in the white code area at the bottom, usually a <QrCode />. */
  code?: ReactNode;
  codeCaption?: string | null;
  platform?: "apple" | "google";
  /** Index of a stamp to animate in, used right after a tap. */
  highlightStamp?: number | null;
  className?: string;
};

function stampColumns(count: number): number {
  if (count <= 6) return count;
  if (count <= 14) return Math.ceil(count / 2);
  return Math.ceil(count / 3);
}

/**
 * The loyalty card as customers see it. One component draws the Apple Wallet and
 * Google Wallet looks so the designer preview, the web card and the tap screen
 * always match what's in the wallet.
 */
export function WalletCard({
  design,
  businessName,
  stamps,
  stampsRequired,
  rewardTitle,
  rewardsAvailable = 0,
  message,
  code,
  codeCaption,
  platform = "apple",
  highlightStamp = null,
  className,
}: WalletCardProps) {
  // Brand colors come from the database, so they're passed as CSS variables.
  const colors = {
    "--card-bg": design.backgroundColor,
    "--card-fg": design.foregroundColor,
    "--card-label": design.labelColor,
    "--card-accent": design.accentColor,
    "--stamp-cols": String(stampColumns(stampsRequired)),
  } as CSSProperties;
  const rewardReady = rewardsAvailable > 0;
  const filled = Math.max(0, Math.min(stamps, stampsRequired));

  return (
    <div
      style={colors}
      className={cn(
        "relative w-full overflow-hidden bg-[var(--card-bg)] text-[var(--card-fg)] shadow-pass",
        platform === "apple" ? "rounded-[22px]" : "rounded-[28px]",
        className,
      )}
    >
      {design.heroDataUrl ? (
        <Image
          src={design.heroDataUrl}
          alt=""
          fill
          unoptimized
          className="pointer-events-none object-cover opacity-20"
        />
      ) : null}

      <div className="relative flex items-center justify-between gap-3 px-5 pt-5">
        <div className="flex min-w-0 items-center gap-2.5">
          <CardLogo design={design} businessName={businessName} />
          <span className="truncate text-[15px] font-semibold">{businessName}</span>
        </div>
        <div className="shrink-0 text-right">
          <p className="text-[10px] font-semibold tracking-[0.08em] text-[var(--card-label)] uppercase">Stamps</p>
          <p className="text-lg leading-tight font-semibold tabular-nums">
            {filled}/{stampsRequired}
          </p>
        </div>
      </div>

      {platform === "google" ? (
        <p className="relative px-5 pt-3 text-[22px] leading-tight font-medium">{design.programName}</p>
      ) : null}

      <div className="relative px-5 pt-4">
        <ul
          aria-label={`${filled} of ${stampsRequired} stamps`}
          className="grid grid-cols-[repeat(var(--stamp-cols),minmax(0,1fr))] gap-2"
        >
          {Array.from({ length: stampsRequired }, (_, index) => {
            const isFilled = index < filled;
            return (
              <li
                key={index}
                className={cn(
                  "flex aspect-square items-center justify-center rounded-full",
                  isFilled
                    ? "bg-[var(--card-accent)] text-[var(--card-bg)]"
                    : "border-[1.5px] border-dashed border-[var(--card-label)]/60 text-[var(--card-label)]/50 app:bg-[var(--card-fg)]/10",
                  highlightStamp === index && "animate-pop",
                )}
              >
                <StampIcon name={design.stampIcon} className="size-[46%]" strokeWidth={isFilled ? 2.4 : 1.8} />
              </li>
            );
          })}
        </ul>
      </div>

      <p className="relative line-clamp-1 px-5 pt-3 text-[12px] text-[var(--card-label)]">{design.rewardLine}</p>

      <div className="relative grid grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] gap-4 px-5 pt-3">
        <div className="min-w-0">
          <p className="text-[10px] font-semibold tracking-[0.08em] text-[var(--card-label)] uppercase">
            {rewardReady ? "Reward ready" : "Reward"}
          </p>
          <p className="truncate text-[15px] font-medium">
            {rewardReady && rewardsAvailable > 1 ? `${rewardsAvailable} × ${rewardTitle}` : rewardTitle}
          </p>
        </div>
        <div className="min-w-0 text-right">
          <p className="text-[10px] font-semibold tracking-[0.08em] text-[var(--card-label)] uppercase">
            {platform === "apple" ? "Card" : "To go"}
          </p>
          <p className="truncate text-[15px] font-medium">
            {platform === "apple"
              ? design.programName
              : rewardReady
                ? "Reward ready"
                : `${Math.max(0, stampsRequired - filled)} stamps`}
          </p>
        </div>
      </div>

      <div className="relative px-5 pt-3 pb-5">
        <div
          className={cn(
            "rounded-xl px-3 py-2",
            rewardReady ? "bg-[var(--card-accent)] text-[var(--card-bg)]" : "bg-[var(--card-fg)]/10",
          )}
        >
          <p
            className={cn(
              "text-[10px] font-semibold tracking-[0.08em] uppercase",
              rewardReady ? "opacity-80" : "text-[var(--card-label)]",
            )}
          >
            Latest
          </p>
          <p className="text-[13px] leading-snug">{message ?? design.rewardLine}</p>
        </div>
      </div>

      {code ? (
        <div className="relative flex flex-col items-center gap-1.5 px-5 pb-5">
          <div className="w-[38%] min-w-28 overflow-hidden rounded-xl bg-white p-2">{code}</div>
          {codeCaption ? (
            <p className="font-mono text-[11px] tracking-wider text-[var(--card-label)]">{codeCaption}</p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function CardLogo({ design, businessName }: { design: CardDesign; businessName: string }) {
  if (design.logoDataUrl) {
    return (
      <Image
        src={design.logoDataUrl}
        alt={`${businessName} logo`}
        width={36}
        height={36}
        unoptimized
        className="size-9 shrink-0 rounded-full bg-white/10 object-cover"
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      className="flex size-9 shrink-0 items-center justify-center rounded-full bg-[var(--card-accent)] text-[13px] font-bold tracking-tight text-[var(--card-bg)]"
    >
      {design.logoText.slice(0, 3)}
    </span>
  );
}
