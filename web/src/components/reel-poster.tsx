import Image from "next/image";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

const TINTS = [
  "from-[#39424a] to-[#1b1f24]",
  "from-[#4a3f39] to-[#241d1b]",
  "from-[#3b4a39] to-[#1c241b]",
  "from-[#463949] to-[#221b24]",
  "from-[#4a4639] to-[#24221b]",
];

type Props = {
  /** A stored thumbnail (`/api/files/...`) or a remote image. Falls back to a tinted tile. */
  src?: string | null;
  alt: string;
  /** Picks the fallback tint, so tiles in a grid don't all look the same. */
  seed?: number;
  className?: string;
  children?: ReactNode;
};

/** A 9:16 tile for a reel or clip, with room for badges on top. */
export function ReelPoster({ src, alt, seed = 0, className, children }: Props) {
  return (
    <div
      className={cn(
        "relative aspect-[9/16] overflow-hidden rounded-2xl bg-gradient-to-b ring-1 ring-black/5",
        TINTS[Math.abs(seed) % TINTS.length],
        className,
      )}
    >
      {src ? (
        <Image src={src} alt={alt} fill unoptimized sizes="(max-width: 768px) 50vw, 240px" className="object-cover" />
      ) : (
        <span className="sr-only">{alt}</span>
      )}
      {children}
    </div>
  );
}
