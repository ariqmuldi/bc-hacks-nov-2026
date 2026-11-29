"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ChevronLeft, Minus, Pause, Play, Plus, RotateCcw } from "lucide-react";
import { cn } from "@/lib/utils";

export type PrompterSection = { label: string; text: string; note?: string };

type Props = { title: string; backHref: string; sections: PrompterSection[] };

const SIZES = ["text-3xl", "text-4xl", "text-5xl", "text-6xl"];
const SPEEDS = [24, 36, 48, 64, 84];

/** Full-screen scrolling script for recording straight from a phone. */
export function Teleprompter({ title, backHref, sections }: Props) {
  const scroller = useRef<HTMLDivElement>(null);
  const [playing, setPlaying] = useState(false);
  const [size, setSize] = useState(1);
  const [speed, setSpeed] = useState(2);

  useEffect(() => {
    if (!playing) return;
    const element = scroller.current;
    if (!element) return;
    let frame = 0;
    let last = performance.now();
    // Scroll positions are whole pixels, so carry the fraction between frames.
    let carry = 0;
    const tick = (now: number) => {
      carry += (SPEEDS[speed] * (now - last)) / 1000;
      last = now;
      const whole = Math.floor(carry);
      if (whole > 0) {
        element.scrollTop += whole;
        carry -= whole;
      }
      if (element.scrollTop + element.clientHeight >= element.scrollHeight - 2) {
        setPlaying(false);
        return;
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);

    // Keep the phone awake while reading, where the browser allows it.
    let lock: WakeLockSentinel | null = null;
    navigator.wakeLock
      ?.request("screen")
      .then((sentinel) => {
        lock = sentinel;
      })
      .catch(() => undefined);
    return () => {
      cancelAnimationFrame(frame);
      void lock?.release();
    };
  }, [playing, speed]);

  const restart = () => {
    setPlaying(false);
    scroller.current?.scrollTo({ top: 0 });
  };

  const control =
    "grid size-11 place-items-center rounded-full text-white/80 transition-colors hover:bg-white/10 hover:text-white disabled:opacity-30";

  return (
    <div className="fixed inset-0 flex flex-col bg-night text-white">
      <header className="flex items-center justify-between gap-3 px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-2">
        <Link href={backHref} className="flex items-center gap-1 rounded-full py-2 pr-3 text-sm text-white/70 hover:text-white">
          <ChevronLeft className="size-4" aria-hidden />
          Script
        </Link>
        <p className="truncate text-sm text-white/50">{title}</p>
      </header>

      <div className="relative flex-1 overflow-hidden">
        {/* Where your eyes should be: just under the lens. */}
        <div className="pointer-events-none absolute inset-x-0 top-[28%] z-10 flex items-center gap-2 px-2" aria-hidden>
          <span className="h-0 w-0 border-y-8 border-l-[10px] border-y-transparent border-l-lime" />
          <span className="h-px flex-1 bg-lime/25" />
        </div>
        <div
          ref={scroller}
          onClick={() => setPlaying((value) => !value)}
          className="h-full overflow-y-auto px-7 [scrollbar-width:none]"
        >
          <div className="mx-auto flex max-w-2xl flex-col gap-12 pt-[28vh] pb-[70vh]">
            {sections.map((section, index) => (
              <section key={`${section.label}-${index}`}>
                <p className="mb-3 font-mono text-xs tracking-[0.16em] text-lime uppercase">
                  {section.label}
                  {section.note ? <span className="ml-2 tracking-normal text-white/40 normal-case">{section.note}</span> : null}
                </p>
                <p className={cn("leading-[1.25] font-semibold tracking-tight", SIZES[size])}>{section.text}</p>
              </section>
            ))}
          </div>
        </div>
      </div>

      <footer className="flex items-center justify-between gap-2 border-t border-white/10 px-3 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <div className="flex items-center">
          <button type="button" className={control} onClick={() => setSize((value) => Math.max(0, value - 1))} disabled={size === 0} aria-label="Smaller text">
            <span className="text-sm font-semibold">A</span>
          </button>
          <button type="button" className={control} onClick={() => setSize((value) => Math.min(SIZES.length - 1, value + 1))} disabled={size === SIZES.length - 1} aria-label="Larger text">
            <span className="text-xl font-semibold">A</span>
          </button>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" className={control} onClick={restart} aria-label="Back to the top">
            <RotateCcw className="size-5" aria-hidden />
          </button>
          <button
            type="button"
            onClick={() => setPlaying((value) => !value)}
            className="grid size-14 place-items-center rounded-full bg-lime text-ink transition-transform active:scale-95"
            aria-label={playing ? "Pause" : "Start scrolling"}
          >
            {playing ? <Pause className="size-6 fill-current" aria-hidden /> : <Play className="size-6 translate-x-0.5 fill-current" aria-hidden />}
          </button>
        </div>
        <div className="flex items-center">
          <button type="button" className={control} onClick={() => setSpeed((value) => Math.max(0, value - 1))} disabled={speed === 0} aria-label="Slower">
            <Minus className="size-5" aria-hidden />
          </button>
          <span className="w-6 text-center font-mono text-xs text-white/60" aria-label={`Speed ${speed + 1} of ${SPEEDS.length}`}>
            {speed + 1}
          </span>
          <button type="button" className={control} onClick={() => setSpeed((value) => Math.min(SPEEDS.length - 1, value + 1))} disabled={speed === SPEEDS.length - 1} aria-label="Faster">
            <Plus className="size-5" aria-hidden />
          </button>
        </div>
      </footer>
    </div>
  );
}
