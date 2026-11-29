"use client";

import { useRouter } from "next/navigation";
import { JoinForm } from "@/components/customer/join-form";
import { WALLET_LABELS, walletChoices } from "@/components/customer/tap-copy";
import type { BrandView, DevicePlatform, JoinDetails, WalletSupport } from "@/components/customer/types";
import { joinByQrAction } from "../actions";

type Props = {
  brand: BrandView;
  platform: DevicePlatform;
  wallets: WalletSupport;
  /** A friend's invite shown on this page. The server checks it again before it counts. */
  referralCode: string | null;
};

/** Join form for the counter poster. On success it opens the new card, which offers the wallet pass. */
export function QrJoin({ brand, platform, wallets, referralCode }: Props) {
  const router = useRouter();
  const wallet = platform === "desktop" ? undefined : walletChoices(platform, wallets)[0];

  const join = async (details: JoinDetails): Promise<string | null> => {
    let result: Awaited<ReturnType<typeof joinByQrAction>>;
    try {
      result = await joinByQrAction({ slug: brand.slug, referralCode, ...details });
    } catch {
      return "We couldn't add your card. Check your connection and try again.";
    }
    if (!result.ok) return result.message;
    // "new=1" makes the card page greet them and hand over the wallet pass once.
    router.replace(`/c/${result.accessToken}?new=1`);
    return null;
  };

  return <JoinForm brand={brand} submitLabel={wallet ? WALLET_LABELS[wallet] : "Get my card"} onJoin={join} />;
}
