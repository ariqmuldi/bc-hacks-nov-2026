"use client";

import { useEffect, useState } from "react";
import { cn, compact } from "@/lib/utils";

// The ten-second loop on the landing page: one recording becomes twelve cuts,
// the cuts collect views, and one of them wins.

const LOOP_SECONDS = 10;
const WINNER = 6;

const TILES = [
  { label: "Hook A", views: 1240, tint: "from-[#39424a] to-[#1b1f24]" },
  { label: "Hook B", views: 2110, tint: "from-[#4a3f39] to-[#241d1b]" },
  { label: "Hook C", views: 980, tint: "from-[#3b4a39] to-[#1c241b]" },
  { label: "Cold open", views: 1730, tint: "from-[#39424a] to-[#1b1f24]" },
  { label: "Text opener", views: 1410, tint: "from-[#463949] to-[#221b24]" },
  { label: "Punch-ins", views: 2450, tint: "from-[#4a4639] to-[#24221b]" },
  { label: "Question hook", views: 3980, tint: "from-[#3b4a39] to-[#1c241b]" },
  { label: "Line captions", views: 1620, tint: "from-[#39424a] to-[#1b1f24]" },
  { label: "No captions", views: 870, tint: "from-[#4a3f39] to-[#241d1b]" },
  { label: "Tight cut", views: 2890, tint: "from-[#463949] to-[#221b24]" },
  { label: "Headline B", views: 1190, tint: "from-[#4a4639] to-[#24221b]" },
  { label: "Trending audio", views: 2040, tint: "from-[#39424a] to-[#1b1f24]" },
] as const;

const STEPS = [
  { until: 2, text: "You film one take." },
  { until: 5, text: "It becomes twelve cuts, each changing one thing." },
  { until: 8.4, text: "They post as trial reels to people who don't follow you." },
  { until: LOOP_SECONDS, text: "The winner goes to your followers." },
];

function ease(value: number): number {
  const clamped = Math.min(1, Math.max(0, value));
  return 1 - (1 - clamped) ** 3;
}

export function DemoLoop() {
  const [time, setTime] = useState(0);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const frame = requestAnimationFrame(() => setTime(9.6));
      return () => cancelAnimationFrame(frame);
    }
    const started = performance.now();
    const timer = setInterval(() => {
      setTime(((performance.now() - started) / 1000) % LOOP_SECONDS);
    }, 80);
    return () => clearInterval(timer);
  }, []);

  const recording = time < 2;
  const decided = time >= 8.4;
  const step = STEPS.findIndex((entry) => time < entry.until);
  const maxViews = TILES[WINNER].views;

  return (
    <figure className="w-full max-w-3xl">
      <div className="relative overflow-hidden rounded-[2rem] bg-night p-4 shadow-lift sm:p-6">
        <div
          className={cn(
            "pointer-events-none absolute inset-0 z-10 flex items-center justify-center transition-opacity duration-500",
            recording ? "opacity-100" : "opacity-0",
          )}
          aria-hidden={!recording}
        >
          <div className="flex aspect-[9/16] h-[78%] flex-col justify-between rounded-3xl bg-gradient-to-b from-[#4b5560] to-[#1d2126] p-4 shadow-lift ring-1 ring-white/10">
            <div className="flex items-center gap-2 self-start rounded-full bg-black/45 px-2.5 py-1 font-mono text-[11px] text-white">
              <span className="size-2 animate-pulse-dot rounded-full bg-coral" />
              REC 0:{String(Math.min(59, Math.floor(time * 14))).padStart(2, "0")}
            </div>
            <div className="mx-auto size-16 rounded-full bg-white/15 sm:size-20" />
            <div className="h-2 w-2/3 self-center rounded-full bg-white/20" />
          </div>
        </div>

        <div
          className={cn(
            "grid grid-cols-4 gap-2 transition-opacity duration-500 sm:grid-cols-6 sm:gap-3",
            recording ? "opacity-0" : "opacity-100",
          )}
        >
          {TILES.map((tile, index) => {
            const shown = time >= 2 + index * 0.16;
            const growth = ease((time - 5 - index * 0.05) / 3);
            const views = Math.round(tile.views * growth);
            const isWinner = decided && index === WINNER;
            return (
              <div
                key={tile.label}
                className={cn(
                  "relative flex aspect-[9/16] flex-col justify-between overflow-hidden rounded-xl bg-gradient-to-b p-1.5 ring-1 transition-all duration-500 sm:rounded-2xl sm:p-2",
                  tile.tint,
                  shown ? "translate-y-0 opacity-100" : "translate-y-3 opacity-0",
                  isWinner ? "scale-[1.04] ring-2 ring-lime" : "ring-white/10",
                  decided && !isWinner ? "opacity-35" : "",
                )}
              >
                <span className="self-start rounded-full bg-black/45 px-1.5 py-0.5 text-[9px] leading-tight font-medium text-white sm:text-[11px]">
                  {tile.label}
                </span>
                {isWinner ? (
                  <span className="absolute inset-x-0 top-1/2 mx-auto w-fit -translate-y-1/2 rounded-full bg-lime px-2 py-0.5 text-[10px] font-semibold text-ink sm:text-xs">
                    Winner
                  </span>
                ) : null}
                <div className="flex flex-col gap-1">
                  <span className="font-mono text-[10px] text-white tabular-nums sm:text-xs">
                    {time >= 5 ? compact(views) : "0"}
                  </span>
                  <svg
                    viewBox="0 0 100 4"
                    preserveAspectRatio="none"
                    className="h-1 w-full overflow-hidden rounded-full bg-white/15"
                    aria-hidden
                  >
                    <rect
                      height="4"
                      width={(tile.views / maxViews) * growth * 100}
                      className={isWinner ? "fill-lime" : "fill-white/70"}
                    />
                  </svg>
                </div>
              </div>
            );
          })}
        </div>

        <div
          className={cn(
            "absolute inset-x-0 bottom-5 z-20 mx-auto w-fit rounded-full bg-paper px-4 py-2 text-sm font-medium text-ink shadow-lift transition-all duration-500",
            decided ? "translate-y-0 opacity-100" : "translate-y-3 opacity-0",
          )}
          aria-hidden={!decided}
        >
          Variant 7 won. Tap to share to your followers.
        </div>
      </div>

      <figcaption className="mt-5 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-sm">
        {STEPS.map((entry, index) => (
          <span
            key={entry.text}
            className={cn(
              "flex items-center gap-2 transition-colors duration-300",
              index === step ? "text-ink" : "text-muted/70",
            )}
          >
            <span
              className={cn(
                "grid size-5 place-items-center rounded-full font-mono text-[11px] transition-colors duration-300",
                index === step ? "bg-ink text-paper" : "bg-wash text-muted",
              )}
            >
              {index + 1}
            </span>
            {entry.text}
          </span>
        ))}
      </figcaption>
    </figure>
  );
}
