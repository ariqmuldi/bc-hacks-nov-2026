"use client";

import { Check, Maximize, Minimize } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { BrandMark, brandVars } from "@/components/customer/brand";
import type { BrandView, CounterState } from "@/components/customer/types";
import { QrCode } from "@/components/qr-code";
import { cn } from "@/lib/cn";
import { getCounterState } from "../actions";

const POLL_MS = 2000;
/** How long the "stamp collected" confirmation stays up. */
const FLASH_MS = 6000;

type Live = Extract<CounterState, { ok: true }>;
type Flash = { title: string; detail: string };

const TAP_TITLES: Record<NonNullable<Live["lastTap"]>["type"], string> = {
  join: "Welcome!",
  stamp: "Stamp collected",
  redeem: "Reward redeemed",
};

type Props = {
  brand: BrandView;
  tapKey: string;
  keyName: string;
  stampsRequired: number;
  initial: Live;
};

/**
 * The counter display: a full-screen code customers scan to collect a stamp, for
 * counters without an NFC tap key. Each code works once and is replaced the moment it
 * is used, so a photo of the screen is worthless (SEC-01).
 */
export function CounterDisplay({ brand, tapKey, keyName, stampsRequired, initial }: Props) {
  const [live, setLive] = useState<Live>(initial);
  const [problem, setProblem] = useState<"signed_out" | "inactive" | "not_found" | "offline" | null>(null);
  const [flash, setFlash] = useState<Flash | null>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const lastEvent = useRef(initial.lastTap?.eventId ?? null);
  const flashTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let active = true;
    const tick = async () => {
      try {
        const next = await getCounterState(tapKey);
        if (!active) return;
        if (!next.ok) {
          setProblem(next.reason);
          return;
        }
        setProblem(null);
        setLive(next);
        const tap = next.lastTap;
        if (tap && tap.eventId !== lastEvent.current) {
          lastEvent.current = tap.eventId;
          setFlash({
            title: TAP_TITLES[tap.type],
            detail: tap.type === "redeem" ? tap.customer : `${tap.customer} · ${tap.stamps} of ${stampsRequired}`,
          });
          if (flashTimer.current) clearTimeout(flashTimer.current);
          flashTimer.current = setTimeout(() => setFlash(null), FLASH_MS);
        }
      } catch {
        if (active) setProblem("offline");
      }
    };
    const timer = setInterval(tick, POLL_MS);
    return () => {
      active = false;
      clearInterval(timer);
      if (flashTimer.current) clearTimeout(flashTimer.current);
    };
  }, [tapKey, stampsRequired]);

  // Keep a counter tablet awake while the display is open, where the browser allows it.
  useEffect(() => {
    let lock: WakeLockSentinel | null = null;
    let released = false;
    const request = async () => {
      try {
        if ("wakeLock" in navigator && !document.hidden) lock = await navigator.wakeLock.request("screen");
        if (released) await lock?.release();
      } catch {
        // Not supported or not allowed: the display still works, the screen may just dim.
      }
    };
    void request();
    document.addEventListener("visibilitychange", request);
    const onFullscreen = () => setFullscreen(document.fullscreenElement !== null);
    document.addEventListener("fullscreenchange", onFullscreen);
    return () => {
      released = true;
      document.removeEventListener("visibilitychange", request);
      document.removeEventListener("fullscreenchange", onFullscreen);
      void lock?.release();
    };
  }, []);

  const toggleFullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void document.documentElement.requestFullscreen?.().catch(() => {});
  };

  return (
    <div
      style={brandVars(brand.design)}
      className="relative flex min-h-dvh flex-col bg-[var(--brand-bg)] text-[var(--brand-fg)]"
    >
      <header className="flex items-center justify-between gap-4 px-6 py-5 sm:px-10">
        <div className="flex min-w-0 items-center gap-3">
          <BrandMark design={brand.design} name={brand.name} className="size-12 text-base" />
          <div className="min-w-0">
            <p className="truncate text-lg font-semibold">{brand.name}</p>
            <p className="truncate text-[13px] text-[var(--brand-label)]">{keyName} · counter display</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href={`/staff/${brand.slug}`}
            className="hidden h-10 items-center rounded-xl px-3 text-sm text-[var(--brand-label)] hover:bg-[var(--brand-fg)]/10 sm:flex"
          >
            Staff mode
          </Link>
          <button
            type="button"
            onClick={toggleFullscreen}
            aria-label={fullscreen ? "Leave full screen" : "Go full screen"}
            className="flex size-10 items-center justify-center rounded-xl text-[var(--brand-label)] hover:bg-[var(--brand-fg)]/10"
          >
            {fullscreen ? <Minimize className="size-5" aria-hidden="true" /> : <Maximize className="size-5" aria-hidden="true" />}
          </button>
        </div>
      </header>

      <main className="flex flex-1 flex-col items-center justify-center gap-8 px-6 pb-10 landscape:flex-row landscape:gap-14 sm:px-10">
        <div className="max-w-md text-center landscape:text-left">
          <h1 className="text-5xl leading-[1.05] font-semibold tracking-tight sm:text-6xl">Scan to collect your stamp</h1>
          <p className="mt-4 text-xl leading-snug text-[var(--brand-label)]">{brand.rewardLine}</p>
          <ol className="mt-6 hidden flex-col gap-2 text-lg text-[var(--brand-label)] sm:flex">
            <li>1. Open your phone&apos;s camera</li>
            <li>2. Point it at the code</li>
            <li>3. Tap the link that appears</li>
          </ol>
        </div>

        <div className="relative w-full max-w-[min(72vw,26rem)] landscape:max-w-[min(56vh,26rem)]">
          <div className="overflow-hidden rounded-[32px] bg-white p-5 shadow-pop">
            {problem === null || problem === "offline" ? (
              <QrCode value={live.url} label="Scan to collect your stamp" margin={1} />
            ) : (
              <div className="flex aspect-square flex-col items-center justify-center gap-2 text-center text-ink">
                <p className="text-xl font-semibold">
                  {problem === "signed_out"
                    ? "Signed out"
                    : problem === "inactive"
                      ? "This tap key is switched off"
                      : "This tap key no longer exists"}
                </p>
                <p className="text-sm text-muted">
                  {problem === "signed_out"
                    ? "Sign in to staff mode again to show the code."
                    : "Turn it back on, or pick another key, in your dashboard under Tap keys."}
                </p>
                <Link href={`/staff/${brand.slug}`} className="mt-2 text-sm font-medium underline underline-offset-4">
                  Open staff mode
                </Link>
              </div>
            )}
          </div>

          {flash ? (
            <div
              role="status"
              className="absolute inset-0 flex animate-pop flex-col items-center justify-center gap-3 rounded-[32px] bg-[var(--brand-accent)] p-6 text-center text-[var(--brand-bg)]"
            >
              <span className="flex size-20 items-center justify-center rounded-full bg-[var(--brand-bg)] text-[var(--brand-accent)]">
                <Check className="size-10" strokeWidth={3} aria-hidden="true" />
              </span>
              <p className="text-3xl font-semibold tracking-tight">{flash.title}</p>
              <p className="text-xl">{flash.detail}</p>
            </div>
          ) : null}
        </div>
      </main>

      <footer className="flex items-center justify-center gap-2 px-6 pb-6 text-[13px] text-[var(--brand-label)]">
        <span className={cn("size-2 rounded-full", problem === null ? "bg-[var(--brand-accent)]" : "bg-bad")} />
        {problem === "offline"
          ? "Reconnecting… the code on screen may be out of date."
          : "Each code works once and changes after every scan."}
      </footer>
    </div>
  );
}
