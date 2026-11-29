import { CircleAlert, CircleCheck, LoaderCircle, Music, RotateCcw, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { SubmitButton } from "@/components/ui/submit-button";
import { VideoPreview } from "@/components/video-preview";
import type { Variant } from "@/lib/db/schema";
import { axisValueLabel } from "@/lib/engine/axes";
import { appUrl } from "@/lib/storage";
import { clock, cn } from "@/lib/utils";
import { AXIS_KEYS, AXIS_LABELS, type AxisKey, type Script } from "@/types/domain";
import { toggleVariant } from "../../actions";

type Props = { variant: Variant; script: Script | null; canEdit: boolean };

/** One variant in the review grid: the render, what it changes, its QA result and its cut plan. */
export function VariantCard({ variant, script, canEdit }: Props) {
  const removed = variant.status === "removed";
  const waiting = variant.status === "planned" || variant.status === "rendering";
  const flagged = variant.status === "flagged";
  const failures = variant.qa?.checks.filter((check) => !check.ok) ?? [];
  const plan = variant.cutPlan;

  return (
    <article
      className={cn(
        "flex flex-col gap-3 rounded-2xl border bg-surface p-3 shadow-card transition-opacity",
        flagged ? "border-coral/50" : "border-line",
        removed && "opacity-50",
      )}
    >
      <div className="relative">
        <VideoPreview
          src={waiting ? null : appUrl(variant.renderKey)}
          poster={appUrl(variant.thumbKey)}
          label={`Variant ${variant.ordinal}: ${variant.label}`}
        />
        <span className="absolute top-2 left-2 rounded-full bg-black/60 px-2 py-0.5 font-mono text-xs text-white backdrop-blur">
          {String(variant.ordinal).padStart(2, "0")}
        </span>
        {waiting ? (
          <span className="absolute inset-0 grid place-items-center">
            <span className="flex items-center gap-2 rounded-full bg-black/60 px-3 py-1.5 text-xs text-white backdrop-blur">
              <LoaderCircle className={cn("size-3.5", variant.status === "rendering" && "animate-spin")} aria-hidden />
              {variant.status === "rendering" ? "Rendering" : "Queued"}
            </span>
          </span>
        ) : null}
      </div>

      <div className="flex flex-col gap-2">
        <div className="flex items-start justify-between gap-2">
          <h3 className="text-[15px] leading-tight font-medium text-ink">{variant.label}</h3>
          <span className="shrink-0 font-mono text-xs text-muted">{clock(variant.duration)}</span>
        </div>
        <p className="text-[13px] leading-snug text-muted">{plan.notes}</p>

        {waiting ? null : flagged ? (
          <p className="flex items-start gap-1.5 text-[13px] leading-snug text-coral-deep">
            <CircleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
            {variant.error ?? (failures.map((check) => check.detail).join(". ") || "Failed QA")}
            {variant.qa && variant.qa.attempts > 1 ? " Re-rendered once, still failing." : ""}
          </p>
        ) : variant.qa ? (
          <p className="flex items-center gap-1.5 text-[13px] text-lime-deep">
            <CircleCheck className="size-3.5" aria-hidden />
            Passed QA{variant.qa.attempts > 1 ? " on the second render" : ""}
          </p>
        ) : null}

        {plan.music.source === "instagram_audio" ? (
          <p className="flex items-center gap-1.5 text-[13px] text-muted">
            <Music className="size-3.5" aria-hidden />
            {plan.music.title}, added by Instagram at publish
          </p>
        ) : null}

        <details className="group">
          <summary className="cursor-pointer list-none text-[13px] font-medium text-ink-soft underline-offset-4 hover:underline [&::-webkit-details-marker]:hidden">
            What this variant uses
          </summary>
          <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[13px]">
            {AXIS_KEYS.map((axis: AxisKey) => (
              <div key={axis} className="contents">
                <dt className="text-muted">{AXIS_LABELS[axis]}</dt>
                <dd className={cn("text-ink-soft", variant.changedAxis === axis && "font-medium text-ink")}>
                  {axisValueLabel(axis, variant.axes[axis], script, "short")}
                  {variant.changedAxis === axis ? <Badge tone="lime" className="ml-1.5 px-1.5 py-0 text-[10px]">changed</Badge> : null}
                </dd>
              </div>
            ))}
          </dl>
          <details className="mt-2">
            <summary className="cursor-pointer list-none text-[13px] text-muted underline-offset-4 hover:underline [&::-webkit-details-marker]:hidden">
              Cut plan ({plan.video.length} picture cuts, {plan.captions.cues.length} caption cues)
            </summary>
            <pre className="mt-2 max-h-64 overflow-auto rounded-lg bg-night p-3 font-mono text-[11px] leading-relaxed text-paper/90">
              {JSON.stringify({ ...plan, captions: { style: plan.captions.style, cues: `${plan.captions.cues.length} cues` } }, null, 2)}
            </pre>
          </details>
        </details>
      </div>

      {canEdit && !waiting ? (
        <form action={toggleVariant.bind(null, variant.id, !removed)} className="mt-auto">
          <SubmitButton variant={removed ? "outline" : "ghost"} size="sm" className="w-full">
            {removed ? <RotateCcw className="size-3.5" aria-hidden /> : <X className="size-3.5" aria-hidden />}
            {removed ? "Put back" : "Remove from the test"}
          </SubmitButton>
        </form>
      ) : null}
    </article>
  );
}
