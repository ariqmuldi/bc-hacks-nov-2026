"use client";

import { useState, useTransition } from "react";
import Image from "next/image";
import { GripVertical, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, Eyebrow } from "@/components/ui/card";
import { cn, seconds } from "@/lib/utils";
import { placeClip, removeClip } from "../../actions";

export type BoardShot = {
  id: string;
  group: string;
  type: "a_roll" | "b_roll";
  text: string;
};

export type BoardClip = {
  id: string;
  filename: string;
  kind: "a_roll" | "b_roll" | "unknown";
  duration: number | null;
  thumb: string | null;
  shotId: string | null;
  said: string | null;
  description: string | null;
};

type Props = { shots: BoardShot[]; clips: BoardClip[]; locked: boolean };

const TRAY = "tray";

/** Footage laid out against the shot list. Clips can be dragged between shots and the unmatched tray. */
export function ClipBoard({ shots, clips, locked }: Props) {
  const [dragging, setDragging] = useState<string | null>(null);
  const [target, setTarget] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const move = (clipId: string, destination: string) => {
    const shotId = destination === TRAY ? null : destination;
    if (clips.find((clip) => clip.id === clipId)?.shotId === shotId) return;
    startTransition(() => placeClip(clipId, shotId));
  };

  const dropProps = (zone: string) =>
    locked
      ? {}
      : {
          onDragOver: (event: React.DragEvent) => {
            event.preventDefault();
            setTarget(zone);
          },
          onDragLeave: () => setTarget((current) => (current === zone ? null : current)),
          onDrop: (event: React.DragEvent) => {
            event.preventDefault();
            const clipId = event.dataTransfer.getData("text/plain") || dragging;
            setTarget(null);
            setDragging(null);
            if (clipId) move(clipId, zone);
          },
        };

  const renderClip = (clip: BoardClip) => (
    <li
      key={clip.id}
      draggable={!locked}
      onDragStart={(event) => {
        event.dataTransfer.setData("text/plain", clip.id);
        event.dataTransfer.effectAllowed = "move";
        setDragging(clip.id);
      }}
      onDragEnd={() => setDragging(null)}
      className={cn(
        "flex min-w-0 items-center gap-3 rounded-xl border border-line bg-surface p-2",
        !locked && "cursor-grab active:cursor-grabbing",
        dragging === clip.id && "opacity-40",
      )}
    >
      {locked ? null : <GripVertical className="hidden size-4 shrink-0 text-line-strong sm:block" aria-hidden />}
      <div className="relative aspect-[9/16] w-10 shrink-0 overflow-hidden rounded-md bg-night">
        {clip.thumb ? <Image src={clip.thumb} alt="" fill unoptimized sizes="40px" className="object-cover" /> : null}
      </div>
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-2 text-sm">
          <span className="truncate font-medium text-ink">{clip.filename}</span>
          <span className="shrink-0 font-mono text-xs text-muted">{seconds(clip.duration)}</span>
        </p>
        <p className="truncate text-xs text-muted">
          {clip.said ? `"${clip.said}"` : (clip.description ?? (clip.kind === "unknown" ? "Not transcribed" : "No speech"))}
        </p>
      </div>
      {locked ? null : (
        <>
          <label className="sr-only" htmlFor={`move-${clip.id}`}>
            Move {clip.filename} to
          </label>
          <select
            id={`move-${clip.id}`}
            value={clip.shotId ?? TRAY}
            disabled={pending}
            onChange={(event) => move(clip.id, event.target.value)}
            className="max-w-28 rounded-lg border border-line bg-surface px-1.5 py-1 text-xs text-ink-soft sm:max-w-36"
          >
            <option value={TRAY}>Unmatched</option>
            {shots.map((shot) => (
              <option key={shot.id} value={shot.id}>
                {shot.group} · {shot.type === "a_roll" ? "A-roll" : "B-roll"}
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={pending}
            onClick={() => startTransition(() => removeClip(clip.id))}
            className="grid size-7 shrink-0 place-items-center rounded-lg text-muted hover:bg-wash hover:text-coral-deep"
            aria-label={`Delete ${clip.filename}`}
          >
            <Trash2 className="size-3.5" aria-hidden />
          </button>
        </>
      )}
    </li>
  );

  const tray = clips.filter((clip) => !clip.shotId);

  return (
    <div className={cn("grid gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]", pending && "opacity-70")}>
      <div className="flex min-w-0 flex-col gap-2">
        {shots.map((shot) => {
          const mine = clips.filter((clip) => clip.shotId === shot.id);
          return (
            <div
              key={shot.id}
              {...dropProps(shot.id)}
              className={cn(
                "min-w-0 rounded-2xl border p-3 transition-colors",
                target === shot.id ? "border-ink bg-lime-wash" : mine.length ? "border-line bg-surface" : "border-dashed border-line-strong",
              )}
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-xs tracking-wide text-muted uppercase">{shot.group}</span>
                <Badge tone={shot.type === "a_roll" ? "dark" : "outline"}>{shot.type === "a_roll" ? "A-roll" : "B-roll"}</Badge>
                {mine.length === 0 ? <span className="text-xs text-muted">No clip yet</span> : null}
              </div>
              <p className="mt-1 text-sm leading-snug text-ink-soft">{shot.text}</p>
              {mine.length ? <ul className="mt-2 flex flex-col gap-1.5">{mine.map(renderClip)}</ul> : null}
            </div>
          );
        })}
      </div>

      <aside className="min-w-0 lg:sticky lg:top-6 lg:self-start">
        <Card
          {...dropProps(TRAY)}
          className={cn("flex flex-col gap-3 p-4 transition-colors", target === TRAY && "border-ink bg-lime-wash")}
        >
          <div>
            <Eyebrow>Unmatched tray</Eyebrow>
            <p className="mt-1 text-sm leading-relaxed text-muted">
              Clips that couldn&apos;t be placed. Drag one onto a shot, or use its menu.
            </p>
          </div>
          {tray.length ? (
            <ul className="flex flex-col gap-1.5">{tray.map(renderClip)}</ul>
          ) : (
            <p className="rounded-xl bg-wash px-3 py-4 text-center text-sm text-muted">Nothing here. Every clip has a shot.</p>
          )}
        </Card>
      </aside>
    </div>
  );
}
