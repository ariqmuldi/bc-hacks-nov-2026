"use client";

import { CircleAlert, PartyPopper, Smartphone } from "lucide-react";
import { useEffect, useRef, useState, useTransition } from "react";
import { Panel } from "@/components/customer/brand";
import { walletChoices, walletUrl } from "@/components/customer/tap-copy";
import type { DevicePlatform, WalletSupport } from "@/components/customer/types";
import { Button } from "@/components/ui/button";
import { adoptCardAction, linkDeviceAction } from "../actions";

type Props = {
  token: string;
  businessName: string;
  /** True right after joining from the counter poster. */
  isNew: boolean;
  /** True when the pass download sent the customer here because no pass could be made. */
  passFailed: boolean;
  platform: DevicePlatform;
  wallets: WalletSupport;
};

/**
 * What happens once when a card link is opened:
 *  - this browser is linked to the card's owner, so the next tap at the counter finds
 *    the card (asking first if the browser already holds someone else's cards);
 *  - a brand-new member is greeted and, where a wallet pass exists, handed it;
 *  - someone whose pass couldn't be made is told so, next to the button to try again.
 */
export function CardArrival({ token, businessName, isNew, passFailed, platform, wallets }: Props) {
  const started = useRef(false);
  const [conflict, setConflict] = useState<number | null>(null);
  const [welcome, setWelcome] = useState(isNew);
  const [passNotice, setPassNotice] = useState(passFailed);
  const canRetry = walletChoices(platform, wallets).length > 0;
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    linkDeviceAction(token).then(
      (result) => {
        if (result.status === "conflict") setConflict(result.otherCards);
      },
      () => {
        // The card still works from this link; linking is retried on the next visit.
      },
    );
    // Drop "?new=1" and "?pass=failed" so a reload doesn't greet them, hand over the
    // pass or report the failure a second time.
    if (isNew || passFailed) window.history.replaceState(null, "", window.location.pathname);
    if (isNew) {
      const wallet = platform === "desktop" ? undefined : walletChoices(platform, wallets)[0];
      if (wallet) window.location.assign(walletUrl(wallet, token));
    }
  }, [token, isNew, passFailed, platform, wallets]);

  const adopt = () =>
    startTransition(async () => {
      try {
        const result = await adoptCardAction(token);
        if (result.ok) setConflict(null);
      } catch {
        // Leave the prompt up so they can try again.
      }
    });

  return (
    <>
      {passNotice ? (
        <Panel className="flex items-start gap-3 border-warn/30 bg-warn-soft">
          <CircleAlert className="mt-0.5 size-6 shrink-0 text-warn" aria-hidden="true" />
          <div role="alert" className="flex-1">
            <p className="text-[15px] font-semibold text-ink">We couldn&apos;t add your card to Apple Wallet</p>
            <p className="text-sm text-ink-2">
              Your card is safe on this page and still collects stamps.
              {canRetry ? " Try the Apple Wallet button below again in a moment." : ""}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setPassNotice(false)}
            className="rounded-lg px-2 py-1 text-[13px] font-medium text-ink-2 hover:bg-white/60"
          >
            Got it
          </button>
        </Panel>
      ) : null}
      {welcome ? (
        <Panel className="flex items-start gap-3 border-good/30 bg-good-soft">
          <PartyPopper className="mt-0.5 size-6 shrink-0 text-good" aria-hidden="true" />
          <div className="flex-1">
            <p className="text-[15px] font-semibold text-ink">You&apos;re in! This is your {businessName} card.</p>
            <p className="text-sm text-ink-2">Tap your phone at the counter on each visit to collect stamps.</p>
          </div>
          <button
            type="button"
            onClick={() => setWelcome(false)}
            className="rounded-lg px-2 py-1 text-[13px] font-medium text-ink-2 hover:bg-white/60"
          >
            Got it
          </button>
        </Panel>
      ) : null}
      {conflict !== null ? (
        <Panel className="flex flex-col gap-3">
          <div className="flex items-start gap-3">
            <Smartphone className="mt-0.5 size-5 shrink-0 text-ink-2" aria-hidden="true" />
            <div>
              <p className="text-[15px] font-semibold text-ink">Use this card on this phone?</p>
              <p className="text-sm text-muted">
                This phone already holds {conflict === 1 ? "another Loop card" : `${conflict} other Loop cards`}. Adding
                this one keeps them together, and taps at {businessName} will stamp this card.
              </p>
            </div>
          </div>
          <Button variant="secondary" disabled={pending} onClick={adopt}>
            Use it on this phone
          </Button>
        </Panel>
      ) : null}
    </>
  );
}
