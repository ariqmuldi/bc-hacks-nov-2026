"use client";

import { useRef, useState } from "react";
import Image from "next/image";
import { Play } from "lucide-react";
import { cn } from "@/lib/utils";

type Props = {
  /** URL of the MP4, usually `/api/files/...`. Without one, only the poster is shown. */
  src: string | null;
  poster: string | null;
  label: string;
  className?: string;
};

/** A 9:16 player: shows the poster, and plays inline with controls once tapped. */
export function VideoPreview({ src, poster, label, className }: Props) {
  const [started, setStarted] = useState(false);
  const video = useRef<HTMLVideoElement>(null);

  return (
    <div className={cn("relative aspect-[9/16] overflow-hidden rounded-2xl bg-night ring-1 ring-black/5", className)}>
      {started && src ? (
        <video
          ref={video}
          src={src}
          poster={poster ?? undefined}
          controls
          autoPlay
          playsInline
          preload="metadata"
          className="size-full object-cover"
          aria-label={label}
        />
      ) : (
        <>
          {poster ? (
            <Image src={poster} alt={label} fill unoptimized sizes="(max-width: 768px) 50vw, 260px" className="object-cover" />
          ) : null}
          {src ? (
            <button
              type="button"
              onClick={() => setStarted(true)}
              className="group absolute inset-0 grid place-items-center focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-lime"
              aria-label={`Play ${label}`}
            >
              <span className="grid size-12 place-items-center rounded-full bg-black/55 text-white backdrop-blur transition-transform group-hover:scale-110">
                <Play className="size-5 translate-x-0.5 fill-current" aria-hidden />
              </span>
            </button>
          ) : null}
        </>
      )}
    </div>
  );
}
