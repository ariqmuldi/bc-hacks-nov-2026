import { Wallet } from "lucide-react";
import { cn } from "@/lib/cn";
import { WALLET_LABELS, walletChoices, walletUrl } from "./tap-copy";
import type { DevicePlatform, WalletSupport } from "./types";

type Props = {
  accessToken: string;
  platform: DevicePlatform;
  wallets: WalletSupport;
  className?: string;
};

/**
 * "Add to Wallet" links for the wallets this server can really issue passes for.
 * Renders nothing when there are none, so callers can explain instead of showing a
 * button that can't work.
 */
export function WalletButtons({ accessToken, platform, wallets, className }: Props) {
  const choices = walletChoices(platform, wallets);
  if (choices.length === 0) return null;
  return (
    <div className={cn("flex flex-col gap-2", className)}>
      {choices.map((kind) => (
        // A file download and an external redirect, not page navigation, so a plain anchor.
        <a
          key={kind}
          href={walletUrl(kind, accessToken)}
          className="flex h-13 items-center justify-center gap-2.5 rounded-2xl bg-ink px-5 text-base font-medium text-white transition-colors hover:bg-ink-2"
        >
          <Wallet className="size-5" aria-hidden="true" />
          {WALLET_LABELS[kind]}
        </a>
      ))}
    </div>
  );
}
