import { Badge } from "@/components/ui/card";
import type { BadgeTone } from "@/components/ui/card";
import type { Campaign } from "@/lib/db/schema";
import { describeTrigger, findTemplate } from "@/lib/domain/campaign-templates";
import { describeWindow } from "@/lib/domain/promotion-triggers";
import { CONFIDENCE_LABELS } from "@/lib/domain/stats";
import type { Confidence } from "@/lib/domain/stats";
import { formatClock } from "@/lib/time";

/** A rate difference in points: 0.21 → "+21 pts". */
export function formatPoints(lift: number): string {
  const points = Math.round(lift * 100);
  return `${points > 0 ? "+" : points < 0 ? "−" : ""}${Math.abs(points)} pts`;
}

const CONFIDENCE_TONES: Record<Confidence, BadgeTone> = {
  none: "neutral",
  low: "warn",
  medium: "info",
  high: "good",
};

export function ConfidenceBadge({ confidence }: { confidence: Confidence }) {
  return <Badge tone={CONFIDENCE_TONES[confidence]}>{CONFIDENCE_LABELS[confidence]}</Badge>;
}

const STATUS: Record<Campaign["status"], { label: string; tone: BadgeTone }> = {
  draft: { label: "Draft", tone: "neutral" },
  active: { label: "On", tone: "good" },
  paused: { label: "Off", tone: "neutral" },
  scheduled: { label: "Scheduled", tone: "info" },
  sent: { label: "Sent", tone: "good" },
  archived: { label: "Cancelled", tone: "neutral" },
};

export function CampaignStatusBadge({ campaign }: { campaign: Campaign }) {
  if (campaign.status === "paused" && campaign.pausedReason) return <Badge tone="bad">Paused automatically</Badge>;
  if (campaign.status === "archived" && campaign.kind === "automation") return <Badge tone="neutral">Ended</Badge>;
  const status = STATUS[campaign.status];
  return <Badge tone={status.tone}>{status.label}</Badge>;
}

export function KindBadge({ campaign }: { campaign: Campaign }) {
  return campaign.messageKind === "marketing" ? (
    <Badge tone="brand">Promotion</Badge>
  ) : (
    <Badge tone="info">Card update</Badge>
  );
}

/** JSON with keys in a fixed order: the database returns stored objects with their keys reordered. */
function stableJson(value: object): string {
  return JSON.stringify(value, Object.keys(value).sort());
}

/** When a campaign fires, in words. Uses the template's specific wording while the trigger is unchanged. */
export function triggerLabel(campaign: Campaign): string {
  const template = findTemplate(campaign.templateKey);
  if (template && stableJson(template.trigger) === stableJson(campaign.trigger)) return template.triggerLabel;
  if (campaign.trigger.type === "time_window") {
    return describeWindow(campaign.trigger, (hour) => formatClock(`${String(hour).padStart(2, "0")}:00`));
  }
  return describeTrigger(campaign.trigger);
}
