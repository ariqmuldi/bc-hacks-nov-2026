import type { CSSProperties } from "react";
import { Badge } from "@/components/ui/card";
import type { BadgeTone } from "@/components/ui/card";
import type { Segment } from "@/lib/db/json-types";
import { LIFECYCLE_LABELS, SEGMENT_LABELS } from "@/lib/domain/lifecycle";
import type { Lifecycle } from "@/lib/domain/lifecycle";

const LIFECYCLE_TONES: Record<Lifecycle, BadgeTone> = {
  new: "info",
  active: "neutral",
  regular: "good",
  vip: "brand",
  at_risk: "warn",
  lapsed: "bad",
};

export function LifecycleBadge({ lifecycle }: { lifecycle: Lifecycle }) {
  return <Badge tone={LIFECYCLE_TONES[lifecycle]}>{LIFECYCLE_LABELS[lifecycle]}</Badge>;
}

const SEGMENT_TONES: Record<Segment, BadgeTone> = {
  all: "neutral",
  new: "info",
  regular: "good",
  vip: "brand",
  at_risk: "warn",
  lapsed: "bad",
  close_to_reward: "info",
  reward_waiting: "good",
  removed: "neutral",
};

export function SegmentBadge({ segment }: { segment: Segment }) {
  return <Badge tone={SEGMENT_TONES[segment]}>{SEGMENT_LABELS[segment]}</Badge>;
}

/** Stamp progress as a small meter: the fill and its track are two steps of one hue. */
export function StampMeter({ stamps, required }: { stamps: number; required: number }) {
  const share = Math.max(0, Math.min(1, required > 0 ? stamps / required : 0));
  const style = { width: `${share * 100}%` } as CSSProperties;
  return (
    <span className="flex items-center gap-2">
      <span className="w-9 shrink-0 text-[13px] tabular-nums text-ink">
        {stamps}/{required}
      </span>
      <span aria-hidden="true" className="block h-1.5 w-16 overflow-hidden rounded-full bg-info-soft">
        <span style={style} className="block h-1.5 rounded-full bg-series-1" />
      </span>
    </span>
  );
}

export function customerName(displayName: string | null, scanCode: string): string {
  return displayName ?? `Member ${scanCode.slice(-4)}`;
}

export const SOURCE_NAMES: Record<string, string> = {
  tap: "Tap at the counter",
  qr: "Counter QR code",
  app: "Loop app",
  staff: "Added by staff",
  referral: "Referral",
};
