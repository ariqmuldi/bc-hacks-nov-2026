// VIP members can carry a card with its own look. The switch happens at a tap, not the
// moment the nightly ranking changes, so the customer sees it on a visit.
import type { CardDesign } from "@/lib/db/json-types";

type DesignSource = { design: CardDesign; vipDesign: CardDesign | null };

/**
 * The design a card is drawn with. The reward line always comes from the normal
 * design: both cards belong to the same program, so they promise the same reward.
 */
export function designForCard(business: DesignSource, card: { vipCardAt: Date | null } | null): CardDesign {
  if (!showsVipCard(business, card) || !business.vipDesign) return business.design;
  return { ...business.vipDesign, rewardLine: business.design.rewardLine };
}

/** True when the card is drawn with the VIP design. */
export function showsVipCard(business: DesignSource, card: { vipCardAt: Date | null } | null): boolean {
  return Boolean(card?.vipCardAt && business.vipDesign);
}

/**
 * What `cards.vipCardAt` becomes at a tap: kept (or started) while the member is a VIP
 * and the business has a VIP card, cleared otherwise.
 */
export function vipCardAtAfterTap(
  card: { isVip: boolean; vipCardAt: Date | null },
  hasVipDesign: boolean,
  now: Date,
): Date | null {
  if (!card.isVip || !hasVipDesign) return null;
  return card.vipCardAt ?? now;
}

/** A starting point for a business's first VIP card: its own card, in black and gold. */
export function starterVipDesign(design: CardDesign): CardDesign {
  return {
    ...design,
    backgroundColor: "#141414",
    foregroundColor: "#FFFFFF",
    labelColor: "#C9B27C",
    accentColor: "#D4AF37",
    programName: `VIP ${design.programName}`.slice(0, 30),
  };
}
