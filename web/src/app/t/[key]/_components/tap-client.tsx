"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { CustomerShell, Panel } from "@/components/customer/brand";
import { JoinForm } from "@/components/customer/join-form";
import {
  UNASKED_JOIN,
  WALLET_LABELS,
  joinsWithoutAsking,
  passHandoffUrl,
  walletChoices,
} from "@/components/customer/tap-copy";
import {
  ChooseView,
  ClaimingView,
  ErrorView,
  InviteBanner,
  JoinHeader,
  JoinPreview,
  JoinedView,
  RedeemedView,
  StampedView,
} from "@/components/customer/tap-views";
import type {
  BrandView,
  DevicePlatform,
  JoinDetails,
  TapState,
  WalletSupport,
} from "@/components/customer/types";
import { claimTapAction, completeTapAction, joinFromTapAction } from "../actions";

type Props = {
  brand: BrandView;
  tapKey: string;
  /** One-time proof from the link, if it carried one. */
  proof: { k: string | null; e: string | null; c: string | null };
  platform: DevicePlatform;
  wallets: WalletSupport;
  appLink: string | null;
};

const UNAVAILABLE: TapState = { status: "error", reason: "unavailable", retryAfterSeconds: null, card: null };

/**
 * The whole tap experience (TAP-02): claims the tap once when the screen opens, then
 * shows whatever this customer needs: join, choose, the stamp, the redemption, or
 * what went wrong.
 *
 * On a phone that can hold the pass, the wallet is the experience and this page is
 * what sits behind it: a first scan joins without a form and opens the wallet's Add
 * sheet, and a member's stamp opens their pass showing the new total. If the browser
 * declines to open the wallet by itself, every one of those screens carries the same
 * link as a button.
 */
export function TapClient({ brand, tapKey, proof, platform, wallets, appLink }: Props) {
  const [state, setState] = useState<TapState | null>(null);
  const [busy, startTransition] = useTransition();
  const claimed = useRef(false);

  useEffect(() => {
    // Development double-runs effects; a tap must only ever be claimed once.
    if (claimed.current) return;
    claimed.current = true;
    const open = async () => {
      let next = await claimTapAction({ key: tapKey, ...proof });
      if (next.status === "join" && joinsWithoutAsking(platform, wallets)) {
        try {
          next = await joinFromTapAction({ sessionId: next.sessionId, ...UNASKED_JOIN });
        } catch {
          // The connection dropped: leave them on the join screen, whose button tries again.
        }
      }
      setState(next);
      const pass = passHandoffUrl(next, platform, wallets);
      if (pass) window.location.assign(pass);
    };
    open().catch(() => setState(UNAVAILABLE));
  }, [tapKey, proof, platform, wallets]);

  if (state === null) return <ClaimingView brand={brand} />;

  if (state.status === "join") {
    const wallet = platform === "desktop" ? undefined : walletChoices(platform, wallets)[0];
    const join = async (details: JoinDetails): Promise<string | null> => {
      let next: TapState;
      try {
        next = await joinFromTapAction({ sessionId: state.sessionId, ...details });
      } catch {
        return "We couldn't add your card. Check your connection and try again.";
      }
      setState(next);
      // The button said "Add to Wallet", so hand over the pass right away. Someone who
      // had left comes back as a stamp (or a refused one) rather than "joined", and is
      // owed the pass just the same. If the browser ignores this, the screen that
      // follows carries the same link as a button.
      const pass = passHandoffUrl(next, platform, wallets);
      if (pass) window.location.assign(pass);
      return null;
    };
    return (
      <CustomerShell design={brand.design} header={<JoinHeader brand={brand} />}>
        {state.invite ? <InviteBanner brand={brand} invite={state.invite} /> : null}
        <JoinPreview brand={brand} invite={state.invite} />
        <Panel>
          <JoinForm
            brand={brand}
            submitLabel={wallet ? WALLET_LABELS[wallet] : "Get my card"}
            onJoin={join}
            appLink={appLink}
          />
        </Panel>
      </CustomerShell>
    );
  }

  if (state.status === "choose") {
    const choose = (action: "redeem" | "stamp") =>
      startTransition(async () => {
        try {
          setState(await completeTapAction({ sessionId: state.sessionId, action }));
        } catch {
          setState(UNAVAILABLE);
        }
      });
    return <ChooseView brand={brand} card={state.card} busy={busy} onChoose={choose} />;
  }

  if (state.status === "joined") {
    return (
      <JoinedView brand={brand} platform={platform} wallets={wallets} card={state.card} returning={state.returning} />
    );
  }
  if (state.status === "stamped") {
    return <StampedView brand={brand} platform={platform} wallets={wallets} state={state} />;
  }
  if (state.status === "redeemed") return <RedeemedView brand={brand} state={state} />;
  return <ErrorView brand={brand} platform={platform} wallets={wallets} state={state} />;
}
