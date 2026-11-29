"use client";

import { ImagePlus, TriangleAlert, Wand, X } from "lucide-react";
import { useId, useState, useTransition } from "react";
import type { ChangeEvent } from "react";
import { LockScreenPreview, PhoneFrame } from "@/components/phone";
import { STAMP_ICON_LABELS, StampIcon } from "@/components/stamp-icon";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Field, FormMessage, Input } from "@/components/ui/field";
import { WalletCard } from "@/components/wallet-card";
import { cn } from "@/lib/cn";
import { STAMP_ICONS } from "@/lib/db/json-types";
import type { CardDesign } from "@/lib/db/json-types";
import { CATEGORY_INFO, designWarnings, isHexColor, mixColors, readableOn } from "@/lib/domain/defaults";
import { rewardReadyMessage, stampMessage } from "@/lib/domain/message-text";
import { saveDesign, saveVipDesign, turnOffVipCard } from "../actions";
import type { DesignState } from "../actions";

type Props = {
  initial: CardDesign;
  businessName: string;
  stampsRequired: number;
  rewardTitle: string;
  /** What publishing updates, shown next to the button. */
  reachNote: string;
  /** False for managers: only an owner can publish a design. */
  canPublish: boolean;
  /**
   * Edits the VIP card instead of the normal one. `enabled` is false until the VIP
   * card is first turned on, while `initial` is only a suggested starting point.
   */
  vip?: { enabled: boolean };
};

const PRESETS = Object.values(CATEGORY_INFO).map((info) => info.palette);

/** Shrinks an uploaded image in the browser so it fits in the card and in a database row. */
async function fileToDataUrl(file: File, maxSize: number, type: "image/png" | "image/jpeg"): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxSize / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("This browser can't process images.");
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL(type, 0.85);
}

/** The two most common distinct colors in an image, for "suggest colors from my logo" (DES-01). */
async function dominantColors(dataUrl: string): Promise<[string, string] | null> {
  const img = new Image();
  img.src = dataUrl;
  await img.decode();
  const canvas = document.createElement("canvas");
  canvas.width = 32;
  canvas.height = 32;
  const context = canvas.getContext("2d");
  if (!context) return null;
  context.drawImage(img, 0, 0, 32, 32);
  const { data } = context.getImageData(0, 0, 32, 32);
  const buckets = new Map<string, { count: number; r: number; g: number; b: number }>();
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 128) continue;
    // 4 bits per channel is coarse enough to group shades of one brand color.
    const key = `${data[i] >> 4}-${data[i + 1] >> 4}-${data[i + 2] >> 4}`;
    const bucket = buckets.get(key) ?? { count: 0, r: 0, g: 0, b: 0 };
    bucket.count += 1;
    bucket.r += data[i];
    bucket.g += data[i + 1];
    bucket.b += data[i + 2];
    buckets.set(key, bucket);
  }
  const toHex = (bucket: { count: number; r: number; g: number; b: number }) =>
    `#${[bucket.r, bucket.g, bucket.b]
      .map((sum) => Math.round(sum / bucket.count).toString(16).padStart(2, "0"))
      .join("")}`.toUpperCase();
  const ranked = [...buckets.values()].sort((a, b) => b.count - a.count).map(toHex);
  const isNeutral = (color: string) => {
    const [r, g, b] = [1, 3, 5].map((start) => parseInt(color.slice(start, start + 2), 16));
    return Math.max(r, g, b) - Math.min(r, g, b) < 24;
  };
  const colorful = ranked.filter((color) => !isNeutral(color));
  const primary = colorful[0] ?? ranked[0];
  if (!primary) return null;
  const secondary = colorful.find((color) => color !== primary) ?? readableOn(primary);
  return [primary, secondary];
}

export function DesignEditor({ initial, businessName, stampsRequired, rewardTitle, reachNote, canPublish, vip }: Props) {
  const [design, setDesign] = useState(initial);
  const [state, setState] = useState<DesignState>(null);
  const [imageError, setImageError] = useState<string | null>(null);
  const [previewReady, setPreviewReady] = useState(false);
  const [platform, setPlatform] = useState<"apple" | "google">("apple");
  const [pending, startTransition] = useTransition();
  const ids = useId();

  const update = (patch: Partial<CardDesign>) => {
    setDesign((current) => ({ ...current, ...patch }));
    setState(null);
  };
  const warnings = designWarnings(design);
  // A VIP card that isn't on yet can be published as suggested, without any edits.
  const changed = JSON.stringify(design) !== JSON.stringify(initial) || (vip !== undefined && !vip.enabled);
  const publish = vip ? saveVipDesign : saveDesign;
  const publishLabel = vip ? (vip.enabled ? "Publish VIP card" : "Turn on VIP card") : "Publish design";
  const previewStamps = previewReady ? 0 : Math.max(1, stampsRequired - 3);
  const previewMessage = previewReady
    ? rewardReadyMessage(rewardTitle)
    : stampMessage(previewStamps, stampsRequired, rewardTitle);

  const onLogo = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      setImageError(null);
      update({ logoDataUrl: await fileToDataUrl(file, 256, "image/png") });
    } catch {
      setImageError("That file couldn't be read as an image. Try a PNG or JPEG.");
    }
  };
  const onHero = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      setImageError(null);
      update({ heroDataUrl: await fileToDataUrl(file, 900, "image/jpeg") });
    } catch {
      setImageError("That file couldn't be read as an image. Try a PNG or JPEG.");
    }
  };
  const suggestFromLogo = async () => {
    if (!design.logoDataUrl) return;
    const colors = await dominantColors(design.logoDataUrl);
    if (!colors) return;
    const [backgroundColor, candidate] = colors;
    const foregroundColor = readableOn(backgroundColor);
    update({
      backgroundColor,
      foregroundColor,
      labelColor: mixColors(backgroundColor, foregroundColor, 0.65),
      accentColor: candidate.toUpperCase() === backgroundColor ? foregroundColor : candidate,
    });
  };

  const colorField = (key: "backgroundColor" | "foregroundColor" | "labelColor" | "accentColor", label: string) => (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={`${ids}-${key}`} className="text-[13px] font-medium text-ink-2">
        {label}
      </label>
      <div className="flex items-center gap-2">
        <input
          type="color"
          aria-label={`${label} picker`}
          value={isHexColor(design[key]) ? design[key] : "#000000"}
          onChange={(event) => update({ [key]: event.target.value.toUpperCase() })}
          className="size-10 shrink-0 cursor-pointer rounded-xl border border-line-strong bg-surface p-1"
        />
        <Input
          id={`${ids}-${key}`}
          value={design[key]}
          onChange={(event) => update({ [key]: event.target.value })}
          maxLength={7}
          className="font-mono uppercase"
        />
      </div>
    </div>
  );

  return (
    <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <div className="flex flex-col gap-4">
        <Card>
          <CardHeader title="Logo and colors" />
          <CardBody className="flex flex-col gap-5">
            <div className="flex flex-wrap items-end gap-3">
              <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-dashed border-line-strong px-4 py-3 text-sm text-ink-2 hover:bg-sunken">
                <ImagePlus className="size-4" aria-hidden="true" />
                {design.logoDataUrl ? "Replace logo" : "Upload logo"}
                <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={onLogo} />
              </label>
              {design.logoDataUrl ? (
                <>
                  <Button variant="secondary" onClick={suggestFromLogo}>
                    <Wand aria-hidden="true" />
                    Suggest colors from logo
                  </Button>
                  <Button variant="ghost" onClick={() => update({ logoDataUrl: null })}>
                    <X aria-hidden="true" />
                    Remove
                  </Button>
                </>
              ) : null}
              <Field label="Monogram" htmlFor={`${ids}-mono`} className="w-28">
                <Input
                  id={`${ids}-mono`}
                  value={design.logoText}
                  maxLength={3}
                  onChange={(event) => update({ logoText: event.target.value.toUpperCase() })}
                />
              </Field>
            </div>
            {imageError ? <FormMessage tone="error">{imageError}</FormMessage> : null}

            <div>
              <p className="mb-2 text-[13px] font-medium text-ink-2">Or start from a palette</p>
              <div className="flex flex-wrap gap-2">
                {PRESETS.map((palette) => (
                  <button
                    key={palette.backgroundColor}
                    type="button"
                    aria-label={`Use palette ${palette.backgroundColor}`}
                    onClick={() => update(palette)}
                    style={{ background: palette.backgroundColor }}
                    className="flex size-9 items-center justify-center rounded-full border border-line-strong"
                  >
                    <span style={{ background: palette.accentColor }} className="size-3.5 rounded-full" />
                  </button>
                ))}
              </div>
            </div>

            <details className="rounded-xl border border-line">
              <summary className="cursor-pointer px-4 py-3 text-sm font-medium text-ink-2 hover:bg-sunken">Custom colors</summary>
              <div className="border-t border-line p-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  {colorField("backgroundColor", "Background")}
                  {colorField("accentColor", "Accent (filled stamps)")}
                  {colorField("foregroundColor", "Text")}
                  {colorField("labelColor", "Labels")}
                </div>
              </div>
            </details>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Stamps and banner" />
          <CardBody className="flex flex-col gap-5">
            <fieldset>
              <legend className="mb-2 text-[13px] font-medium text-ink-2">Stamp icon</legend>
              <div className="flex flex-wrap gap-2">
                {STAMP_ICONS.map((icon) => (
                  <button
                    key={icon}
                    type="button"
                    aria-label={STAMP_ICON_LABELS[icon]}
                    aria-pressed={design.stampIcon === icon}
                    onClick={() => update({ stampIcon: icon })}
                    className={cn(
                      "flex size-11 items-center justify-center rounded-xl border",
                      design.stampIcon === icon
                        ? "border-ink bg-ink text-white"
                        : "border-line-strong text-ink-2 hover:bg-sunken",
                    )}
                  >
                    <StampIcon name={icon} className="size-5" />
                  </button>
                ))}
              </div>
            </fieldset>
            <div className="flex flex-wrap items-center gap-3">
              <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-dashed border-line-strong px-4 py-3 text-sm text-ink-2 hover:bg-sunken">
                <ImagePlus className="size-4" aria-hidden="true" />
                {design.heroDataUrl ? "Replace banner image" : "Add a banner image (optional)"}
                <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={onHero} />
              </label>
              {design.heroDataUrl ? (
                <Button variant="ghost" onClick={() => update({ heroDataUrl: null })}>
                  <X aria-hidden="true" />
                  Remove banner
                </Button>
              ) : null}
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Card text" />
          <CardBody className="grid gap-4 sm:grid-cols-2">
            <Field label="Card title" htmlFor={`${ids}-title`} hint={`${design.programName.length}/24 characters`}>
              <Input
                id={`${ids}-title`}
                value={design.programName}
                maxLength={30}
                onChange={(event) => update({ programName: event.target.value })}
              />
            </Field>
            {vip ? (
              <div className="flex flex-col gap-1.5">
                <p className="text-[13px] font-medium text-ink-2">Reward line</p>
                <p className="text-sm text-muted">Same as your normal card: {design.rewardLine}</p>
              </div>
            ) : (
              <Field label="Reward line" htmlFor={`${ids}-line`} hint={`${design.rewardLine.length}/44 characters`}>
                <Input
                  id={`${ids}-line`}
                  value={design.rewardLine}
                  maxLength={60}
                  onChange={(event) => update({ rewardLine: event.target.value })}
                />
              </Field>
            )}
          </CardBody>
        </Card>

        {warnings.length > 0 ? (
          <ul className="flex flex-col gap-2 rounded-2xl border border-warn/25 bg-warn-soft p-4">
            {warnings.map((warning) => (
              <li key={warning.field} className="flex items-start gap-2 text-[13px] text-warn">
                <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                {warning.message}
              </li>
            ))}
          </ul>
        ) : null}

        {canPublish ? (
          <div className="flex flex-wrap items-center gap-3">
            <Button
              variant="brand"
              size="lg"
              disabled={!changed || pending}
              aria-busy={pending}
              onClick={() => startTransition(async () => setState(await publish(design)))}
            >
              {pending ? "Publishing…" : publishLabel}
            </Button>
            <Button
              variant="ghost"
              disabled={JSON.stringify(design) === JSON.stringify(initial) || pending}
              onClick={() => update(initial)}
            >
              Discard changes
            </Button>
            {vip?.enabled ? (
              <Button
                variant="ghost"
                disabled={pending}
                onClick={() => startTransition(async () => setState(await turnOffVipCard()))}
              >
                Turn off VIP card
              </Button>
            ) : null}
            <p className="text-[13px] text-muted">{reachNote}</p>
          </div>
        ) : (
          <p className="text-[13px] text-muted">Only an owner can publish.</p>
        )}
        {state ? <FormMessage tone={state.ok ? "success" : "error"}>{state.message}</FormMessage> : null}
      </div>

      <div className="flex flex-col gap-4 xl:sticky xl:top-6">
        <div className="flex items-center justify-between">
          <p className="text-[15px] font-semibold">Live preview</p>
          <div className="flex gap-1 rounded-xl bg-sunken p-1" role="group" aria-label="Card state">
            {[
              { ready: false, label: "In progress" },
              { ready: true, label: "Reward ready" },
            ].map((option) => (
              <button
                key={option.label}
                type="button"
                aria-pressed={previewReady === option.ready}
                onClick={() => setPreviewReady(option.ready)}
                className={cn(
                  "h-8 rounded-lg px-3 text-[13px]",
                  previewReady === option.ready ? "bg-surface font-medium text-ink shadow-card" : "text-muted",
                )}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>
        <figure className="mx-auto flex w-full max-w-[340px] flex-col gap-2">
          <WalletCard
            design={design}
            businessName={businessName}
            stamps={previewStamps}
            stampsRequired={stampsRequired}
            rewardTitle={rewardTitle}
            rewardsAvailable={previewReady ? 1 : 0}
            message={previewMessage}
            platform={platform}
          />
          <div className="flex justify-center gap-1" role="group" aria-label="Wallet preview">
            {(["apple", "google"] as const).map((option) => (
              <Button
                key={option}
                size="sm"
                variant={platform === option ? "primary" : "ghost"}
                aria-pressed={platform === option}
                onClick={() => setPlatform(option)}
              >
                {option === "apple" ? "Apple Wallet" : "Google Wallet"}
              </Button>
            ))}
          </div>
        </figure>
        <figure className="flex flex-col gap-2">
          <PhoneFrame className="max-w-[240px]">
            <LockScreenPreview title={businessName} body={previewMessage} />
          </PhoneFrame>
          <figcaption className="text-center text-[13px] text-muted">Lock screen after a stamp</figcaption>
        </figure>
      </div>
    </div>
  );
}
