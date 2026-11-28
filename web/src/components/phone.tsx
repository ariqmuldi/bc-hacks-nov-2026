import { WalletCards } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

/** A phone outline for previews. Purely decorative; the content inside stays accessible. */
export function PhoneFrame({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={cn(
        "relative mx-auto w-full max-w-[300px] rounded-[44px] border-[10px] border-ink bg-ink shadow-pop",
        className,
      )}
    >
      <div
        aria-hidden="true"
        className="absolute top-2 left-1/2 z-10 h-6 w-24 -translate-x-1/2 rounded-full bg-ink"
      />
      <div className="relative aspect-[9/19] overflow-hidden rounded-[34px] bg-canvas">{children}</div>
    </div>
  );
}

type LockScreenProps = {
  /** Shown as the notification title; Wallet uses the pass's organization name. */
  title: string;
  body: string;
  timeLabel?: string;
  className?: string;
};

/** A lock screen with one Wallet notification, to preview how a message will look (AUTO-15). */
export function LockScreenPreview({ title, body, timeLabel = "9:41", className }: LockScreenProps) {
  return (
    <div
      className={cn(
        "flex h-full flex-col items-center bg-linear-to-b from-[#2b3350] via-[#59476b] to-[#c97b63] px-3 pt-12 text-white",
        className,
      )}
    >
      <p className="text-[13px] font-medium opacity-80">Lock screen preview</p>
      <p className="text-6xl leading-none font-semibold tracking-tight">{timeLabel}</p>
      <div className="mt-6 w-full animate-drop rounded-2xl bg-white/85 p-3 text-ink shadow-lg backdrop-blur">
        <div className="flex items-center gap-2">
          <span className="flex size-5 items-center justify-center rounded-md bg-ink text-white">
            <WalletCards className="size-3" aria-hidden="true" />
          </span>
          <p className="min-w-0 flex-1 truncate text-[12px] font-semibold">{title}</p>
          <p className="text-[11px] text-muted">now</p>
        </div>
        <p className="mt-1 line-clamp-4 text-[13px] leading-snug">{body}</p>
      </div>
    </div>
  );
}
