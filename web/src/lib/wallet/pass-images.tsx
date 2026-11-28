import "server-only";
import { ImageResponse } from "next/og";
import type { ReactElement } from "react";
import type { CardDesign } from "@/lib/db/json-types";

// Images inside an Apple Wallet pass, drawn with next/og (no native modules). next/og
// only understands inline styles and flexbox, which is why this file uses `style`.

export type PassImages = Record<string, Buffer>;

export type PassImageInput = {
  design: CardDesign;
  stamps: number;
  stampsRequired: number;
  rewardTitle: string;
  rewardsAvailable: number;
};

/** Point sizes Apple documents for a store card. */
const ICON = 29;
const LOGO = 50;
const STRIP = { width: 375, height: 144 };

async function png(element: ReactElement, width: number, height: number): Promise<Buffer> {
  const response = new ImageResponse(element, { width, height });
  return Buffer.from(await response.arrayBuffer());
}

function Monogram({ design, size, round }: { design: CardDesign; size: number; round: boolean }) {
  if (design.logoDataUrl) {
    return (
      <div style={{ display: "flex", width: size, height: size, background: design.backgroundColor }}>
        {/* next/og draws plain <img> elements; next/image doesn't apply here. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={design.logoDataUrl}
          alt=""
          width={size}
          height={size}
          style={{ objectFit: "cover", borderRadius: round ? size / 2 : 0 }}
        />
      </div>
    );
  }
  const text = design.logoText.slice(0, 3) || "L";
  return (
    <div
      style={{
        display: "flex",
        width: size,
        height: size,
        alignItems: "center",
        justifyContent: "center",
        background: round ? design.accentColor : design.backgroundColor,
        color: round ? design.backgroundColor : design.accentColor,
        borderRadius: round ? size / 2 : 0,
        fontSize: size * (text.length > 2 ? 0.34 : 0.42),
        fontWeight: 700,
        letterSpacing: -size * 0.01,
      }}
    >
      {text}
    </div>
  );
}

function stampColumns(count: number): number {
  if (count <= 6) return count;
  if (count <= 14) return Math.ceil(count / 2);
  return Math.ceil(count / 3);
}

function Strip({ input, scale }: { input: PassImageInput; scale: number }) {
  const { design } = input;
  const width = STRIP.width * scale;
  const height = STRIP.height * scale;

  if (input.rewardsAvailable > 0) {
    // A full-bleed accent strip, so a card with a reward waiting looks different at a glance.
    return (
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          width,
          height,
          alignItems: "center",
          justifyContent: "center",
          background: design.accentColor,
          color: design.backgroundColor,
        }}
      >
        <div style={{ display: "flex", fontSize: 13 * scale, fontWeight: 700, letterSpacing: 2 * scale }}>
          REWARD READY
        </div>
        <div style={{ display: "flex", fontSize: 30 * scale, fontWeight: 700, marginTop: 4 * scale }}>
          {input.rewardsAvailable > 1 ? `${input.rewardsAvailable} x ${input.rewardTitle}` : input.rewardTitle}
        </div>
      </div>
    );
  }

  const count = Math.max(1, input.stampsRequired);
  const columns = stampColumns(count);
  const rows = Math.ceil(count / columns);
  const gap = 8 * scale;
  const padX = 20 * scale;
  const padY = 16 * scale;
  const size = Math.floor(
    Math.min((width - padX * 2 - gap * (columns - 1)) / columns, (height - padY * 2 - gap * (rows - 1)) / rows),
  );
  const filled = Math.max(0, Math.min(input.stamps, count));
  const gridWidth = size * columns + gap * (columns - 1);

  return (
    <div
      style={{
        display: "flex",
        width,
        height,
        alignItems: "center",
        justifyContent: "center",
        background: design.backgroundColor,
      }}
    >
      <div style={{ display: "flex", flexWrap: "wrap", width: gridWidth, gap }}>
        {Array.from({ length: count }, (_, index) => {
          const isFilled = index < filled;
          return (
            <div
              key={index}
              style={{
                display: "flex",
                width: size,
                height: size,
                borderRadius: size / 2,
                alignItems: "center",
                justifyContent: "center",
                background: isFilled ? design.accentColor : "transparent",
                border: isFilled ? "none" : `${Math.max(1, Math.round(1.5 * scale))}px solid ${design.labelColor}`,
                opacity: isFilled ? 1 : 0.55,
              }}
            >
              {isFilled ? (
                <div
                  style={{
                    display: "flex",
                    width: size * 0.42,
                    height: size * 0.42,
                    borderRadius: size * 0.21,
                    border: `${Math.max(1, Math.round(2 * scale))}px solid ${design.backgroundColor}`,
                  }}
                />
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}

const cache = new Map<string, Promise<PassImages>>();
const CACHE_LIMIT = 300;

async function render(input: PassImageInput): Promise<PassImages> {
  const { design } = input;
  const [icon, icon2, icon3, logo, logo2, strip, strip2, strip3] = await Promise.all([
    png(<Monogram design={design} size={ICON} round={false} />, ICON, ICON),
    png(<Monogram design={design} size={ICON * 2} round={false} />, ICON * 2, ICON * 2),
    png(<Monogram design={design} size={ICON * 3} round={false} />, ICON * 3, ICON * 3),
    png(<Monogram design={design} size={LOGO} round />, LOGO, LOGO),
    png(<Monogram design={design} size={LOGO * 2} round />, LOGO * 2, LOGO * 2),
    png(<Strip input={input} scale={1} />, STRIP.width, STRIP.height),
    png(<Strip input={input} scale={2} />, STRIP.width * 2, STRIP.height * 2),
    png(<Strip input={input} scale={3} />, STRIP.width * 3, STRIP.height * 3),
  ]);
  return {
    "icon.png": icon,
    "icon@2x.png": icon2,
    "icon@3x.png": icon3,
    "logo.png": logo,
    "logo@2x.png": logo2,
    "strip.png": strip,
    "strip@2x.png": strip2,
    "strip@3x.png": strip3,
  };
}

/** Icon, logo and stamp-grid strip for a pass. Results are reused for identical inputs. */
export function renderPassImages(input: PassImageInput): Promise<PassImages> {
  const key = JSON.stringify([
    input.design,
    Math.min(input.stamps, input.stampsRequired),
    input.stampsRequired,
    input.rewardsAvailable > 0 ? [input.rewardsAvailable, input.rewardTitle] : 0,
  ]);
  let images = cache.get(key);
  if (!images) {
    if (cache.size >= CACHE_LIMIT) cache.clear();
    images = render(input).catch((error: unknown) => {
      cache.delete(key);
      throw error;
    });
    cache.set(key, images);
  }
  return images;
}

/** A square monogram (or the uploaded logo) as a PNG, for places that need a logo URL. */
export function renderLogoPng(design: CardDesign, size = 256): Promise<Buffer> {
  return png(<Monogram design={design} size={size} round />, size, size);
}
