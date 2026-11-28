"use client";

import { Gift, Sparkles } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Panel } from "@/components/customer/brand";
import { progressLine, shortDate } from "@/components/customer/tap-copy";
import type { BrandView, CardView } from "@/components/customer/types";
import { QrCode } from "@/components/qr-code";
import { WalletCard } from "@/components/wallet-card";
import { getCardSnapshot } from "../actions";

const POLL_MS = 3000;

/**
 * The card itself, kept current while the page is open: a stamp added at the counter
 * shows up here within a few seconds, with the new stamp animating in.
 */
export function CardLive({ brand, initial }: { brand: BrandView; initial: CardView }) {
  const router = useRouter();
  const [card, setCard] = useState(initial);
  const [highlight, setHighlight] = useState<number | null>(null);
  const latest = useRef(initial);

  useEffect(() => {
    let active = true;
    const tick = async () => {
      if (document.hidden) return;
      try {
        const next = await getCardSnapshot(latest.current.accessToken);
        if (!active || !next || next.version === latest.current.version) return;
        const previous = latest.current;
        latest.current = next;
        setHighlight(next.stamps > previous.stamps ? next.stamps - 1 : null);
        setCard(next);
        // Bring the history and settings below in line with the card.
        router.refresh();
      } catch {
        // A missed poll is fine; the next one catches up.
      }
    };
    const timer = setInterval(tick, POLL_MS);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [router]);

  return (
    <>
      <div>
        <WalletCard
          design={brand.design}
          businessName={brand.name}
          stamps={card.stamps}
          stampsRequired={card.stampsRequired}
          rewardTitle={card.rewardTitle}
          rewardsAvailable={card.rewards.length}
          message={card.message}
          highlightStamp={highlight}
          code={<QrCode value={card.scanCode} label={`Card code ${card.scanCode}, for staff to scan`} />}
          codeCaption={card.scanCode}
        />
        <p className="mt-3 flex items-center justify-center gap-2 text-[13px] text-muted" aria-live="polite">
          <span className="relative flex size-2">
            <span className="absolute inset-0 animate-ring rounded-full bg-good" />
            <span className="relative size-2 rounded-full bg-good" />
          </span>
          {card.stamps} of {card.stampsRequired} ·{" "}
          {progressLine(card.stamps, card.stampsRequired, card.rewardTitle, card.rewards.length)} · updates live
        </p>
      </div>

      {card.rewards.length > 0 ? (
        <Panel className="border-good/30 bg-good-soft">
          <h2 className="flex items-center gap-2 text-[15px] font-semibold text-ink">
            <Gift className="size-5 text-good" aria-hidden="true" />
            {card.rewards.length === 1 ? "Reward ready" : `${card.rewards.length} rewards ready`}
          </h2>
          <ul className="mt-2 flex flex-col gap-1.5">
            {card.rewards.map((reward) => (
              <li key={reward.id} className="flex items-baseline justify-between gap-3 text-[15px] text-ink">
                <span className="font-medium">{reward.title}</span>
                <span className="text-[13px] text-ink-2">
                  {reward.expiresAt ? `Use by ${shortDate(reward.expiresAt)}` : "Never expires"}
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-[13px] text-ink-2">Tap your phone at the counter and choose to use it.</p>
        </Panel>
      ) : null}

      {card.offer ? (
        <Panel className="border-brand/30 bg-brand-soft">
          <h2 className="flex items-center gap-2 text-[15px] font-semibold text-ink">
            <Sparkles className="size-5 text-brand-ink" aria-hidden="true" />
            {card.offer.title}
          </h2>
          {card.offer.description ? <p className="mt-1 text-sm text-ink-2">{card.offer.description}</p> : null}
          <p className="mt-1 text-[13px] text-ink-2">
            Applied automatically on your next tap{card.offer.endsAt ? `, until ${shortDate(card.offer.endsAt)}` : ""}.
          </p>
        </Panel>
      ) : null}
    </>
  );
}
