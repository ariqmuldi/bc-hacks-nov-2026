import "server-only";
import { createCanvas, type SKRSContext2D } from "@napi-rs/canvas";

// Draws the text layer of a reel: captions, the on-screen headline and the
// text-only opener. FFmpeg then lays these transparent frames over the video.

const FONT = '"SF Pro Display", "Helvetica Neue", "Inter", "Arial", sans-serif';
const LIME = "#c8f53a";
const INK = "#0e0e0c";

export type OverlayState = {
  headline?: string;
  opener?: string;
  caption?: { style: "word" | "line"; text: string; activeWord?: number };
};

export function stateKey(state: OverlayState): string {
  return JSON.stringify([state.headline ?? "", state.opener ?? "", state.caption ?? null]);
}

function wrap(ctx: SKRSContext2D, text: string, maxWidth: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(next).width > maxWidth) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function roundedRect(ctx: SKRSContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawHeadline(ctx: SKRSContext2D, width: number, height: number, text: string): void {
  const size = Math.round(width * 0.054);
  ctx.font = `800 ${size}px ${FONT}`;
  ctx.textBaseline = "middle";
  ctx.textAlign = "center";
  const lines = wrap(ctx, text, width * 0.78).slice(0, 3);
  const lineHeight = size * 1.5;
  let y = height * 0.135;
  for (const line of lines) {
    const w = ctx.measureText(line).width + size * 0.9;
    ctx.fillStyle = "#ffffff";
    roundedRect(ctx, (width - w) / 2, y - lineHeight / 2, w, lineHeight, size * 0.32);
    ctx.fill();
    ctx.fillStyle = INK;
    ctx.fillText(line, width / 2, y + size * 0.04);
    y += lineHeight + 6;
  }
}

function drawOpener(ctx: SKRSContext2D, width: number, height: number, text: string): void {
  let size = Math.round(width * 0.098);
  ctx.textBaseline = "middle";
  ctx.textAlign = "center";
  let lines: string[] = [];
  // Shrink until the line count is comfortable.
  for (; size > width * 0.055; size -= 6) {
    ctx.font = `800 ${size}px ${FONT}`;
    // A line break in the text is kept; long lines wrap.
    lines = text.split("\n").flatMap((line) => wrap(ctx, line, width * 0.82));
    if (lines.length <= 5) break;
  }
  const lineHeight = size * 1.16;
  const top = height * 0.44 - ((lines.length - 1) * lineHeight) / 2;
  ctx.fillStyle = LIME;
  roundedRect(ctx, width / 2 - size * 0.9, top - lineHeight * 0.95, size * 1.8, size * 0.16, size * 0.08);
  ctx.fill();
  ctx.lineJoin = "round";
  ctx.lineWidth = size * 0.14;
  ctx.strokeStyle = "rgba(14,14,12,0.85)";
  ctx.fillStyle = "#ffffff";
  lines.forEach((line, index) => {
    const y = top + index * lineHeight;
    ctx.strokeText(line, width / 2, y);
    ctx.fillText(line, width / 2, y);
  });
}

function drawWordCaption(ctx: SKRSContext2D, width: number, height: number, text: string, active?: number): void {
  const size = Math.round(width * 0.083);
  ctx.font = `800 ${size}px ${FONT}`;
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.lineJoin = "round";
  const words = text.split(/\s+/).filter(Boolean);
  const space = ctx.measureText(" ").width;
  const maxWidth = width * 0.84;
  // Lay the words out on one line, or two if they don't fit.
  const rows: Array<Array<{ word: string; index: number; width: number }>> = [[]];
  let rowWidth = 0;
  words.forEach((word, index) => {
    const w = ctx.measureText(word).width;
    const row = rows[rows.length - 1];
    if (row.length && rowWidth + space + w > maxWidth) {
      rows.push([{ word, index, width: w }]);
      rowWidth = w;
    } else {
      rowWidth += (row.length ? space : 0) + w;
      row.push({ word, index, width: w });
    }
  });
  const lineHeight = size * 1.18;
  const top = height * 0.68 - ((rows.length - 1) * lineHeight) / 2;
  rows.forEach((row, rowIndex) => {
    const total = row.reduce((sum, item) => sum + item.width, 0) + space * (row.length - 1);
    let x = (width - total) / 2;
    const y = top + rowIndex * lineHeight;
    for (const item of row) {
      ctx.lineWidth = size * 0.17;
      ctx.strokeStyle = INK;
      ctx.strokeText(item.word, x, y);
      ctx.fillStyle = item.index === active ? LIME : "#ffffff";
      ctx.fillText(item.word, x, y);
      x += item.width + space;
    }
  });
}

function drawLineCaption(ctx: SKRSContext2D, width: number, height: number, text: string): void {
  const size = Math.round(width * 0.05);
  ctx.font = `700 ${size}px ${FONT}`;
  ctx.textBaseline = "middle";
  ctx.textAlign = "center";
  const lines = wrap(ctx, text, width * 0.8).slice(0, 3);
  const lineHeight = size * 1.34;
  const boxWidth = Math.max(...lines.map((line) => ctx.measureText(line).width)) + size * 1.2;
  const boxHeight = lines.length * lineHeight + size * 0.6;
  const centerY = height * 0.7;
  ctx.fillStyle = "rgba(14,14,12,0.68)";
  roundedRect(ctx, (width - boxWidth) / 2, centerY - boxHeight / 2, boxWidth, boxHeight, size * 0.42);
  ctx.fill();
  ctx.fillStyle = "#ffffff";
  lines.forEach((line, index) => {
    ctx.fillText(line, width / 2, centerY - ((lines.length - 1) * lineHeight) / 2 + index * lineHeight);
  });
}

/** One transparent PNG the size of the video with the given text drawn on it. */
export async function overlayFrame(width: number, height: number, state: OverlayState): Promise<Buffer> {
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext("2d");
  if (state.opener) drawOpener(ctx, width, height, state.opener);
  if (state.headline) drawHeadline(ctx, width, height, state.headline);
  if (state.caption) {
    if (state.caption.style === "word") {
      drawWordCaption(ctx, width, height, state.caption.text, state.caption.activeWord);
    } else {
      drawLineCaption(ctx, width, height, state.caption.text);
    }
  }
  return canvas.encode("png");
}

/** A stand-in picture for generated sample clips, so it is obvious they are placeholders. */
export async function sampleBackdrop(
  width: number,
  height: number,
  options: { kind: "a_roll" | "b_roll"; title: string; subtitle: string; tint: [string, string] },
): Promise<Buffer> {
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext("2d");
  const gradient = ctx.createLinearGradient(0, 0, width * 0.4, height);
  gradient.addColorStop(0, options.tint[0]);
  gradient.addColorStop(1, options.tint[1]);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, height);

  if (options.kind === "a_roll") {
    // A simple head and shoulders, where the creator would be.
    ctx.fillStyle = "rgba(255,255,255,0.16)";
    ctx.beginPath();
    ctx.arc(width / 2, height * 0.4, width * 0.17, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(width / 2, height * 0.78, width * 0.36, height * 0.24, 0, Math.PI, 0);
    ctx.fill();
  } else {
    ctx.strokeStyle = "rgba(255,255,255,0.14)";
    ctx.lineWidth = 3;
    for (let i = 0; i < 9; i += 1) {
      ctx.beginPath();
      ctx.arc(width * 0.5, height * 0.46, 70 + i * 62, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `600 ${Math.round(width * 0.034)}px ${FONT}`;
  const chip = "SAMPLE FOOTAGE";
  const chipWidth = ctx.measureText(chip).width + 44;
  ctx.fillStyle = "rgba(0,0,0,0.42)";
  roundedRect(ctx, (width - chipWidth) / 2, height * 0.06, chipWidth, 56, 28);
  ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.9)";
  ctx.fillText(chip, width / 2, height * 0.06 + 29);

  ctx.font = `700 ${Math.round(width * 0.05)}px ${FONT}`;
  ctx.fillStyle = "rgba(255,255,255,0.92)";
  ctx.fillText(options.title, width / 2, height * 0.9);
  ctx.font = `500 ${Math.round(width * 0.032)}px ${FONT}`;
  ctx.fillStyle = "rgba(255,255,255,0.6)";
  wrap(ctx, options.subtitle, width * 0.8)
    .slice(0, 2)
    .forEach((line, index) => ctx.fillText(line, width / 2, height * 0.935 + index * 44));
  return canvas.encode("png");
}
