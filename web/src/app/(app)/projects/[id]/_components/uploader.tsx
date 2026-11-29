"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CircleAlert, CircleCheck, LoaderCircle, Upload } from "lucide-react";
import { cn } from "@/lib/utils";

type Item = { name: string; progress: number; state: "waiting" | "uploading" | "done" | "error"; error?: string };

function send(projectId: string, file: File, onProgress: (share: number) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open("POST", `/api/uploads?projectId=${encodeURIComponent(projectId)}&filename=${encodeURIComponent(file.name)}`);
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(event.loaded / event.total);
    };
    request.onload = () => {
      if (request.status >= 200 && request.status < 300) {
        resolve();
        return;
      }
      let message = "The upload failed.";
      try {
        message = (JSON.parse(request.responseText) as { error?: string }).error ?? message;
      } catch {
        // Keep the generic message.
      }
      reject(new Error(message));
    };
    request.onerror = () => reject(new Error("The connection dropped."));
    request.send(file);
  });
}

/** Drop in all the clips at once, from a phone or a desktop. */
export function Uploader({ projectId }: { projectId: string }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [over, setOver] = useState(false);
  const busy = items.some((item) => item.state === "waiting" || item.state === "uploading");

  const upload = async (files: File[]) => {
    const videos = files.filter((file) => file.type.startsWith("video/") || /\.(mp4|mov|m4v|webm)$/i.test(file.name));
    if (videos.length === 0) return;
    setItems(videos.map((file) => ({ name: file.name, progress: 0, state: "waiting" })));
    const patch = (index: number, change: Partial<Item>) =>
      setItems((current) => current.map((item, position) => (position === index ? { ...item, ...change } : item)));
    for (const [index, file] of videos.entries()) {
      patch(index, { state: "uploading" });
      try {
        await send(projectId, file, (progress) => patch(index, { progress }));
        patch(index, { state: "done", progress: 1 });
      } catch (error) {
        patch(index, { state: "error", error: error instanceof Error ? error.message : "The upload failed." });
      }
    }
    router.refresh();
  };

  return (
    <div className="flex flex-col gap-3">
      <button
        type="button"
        onClick={() => input.current?.click()}
        onDragOver={(event) => {
          event.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(event) => {
          event.preventDefault();
          setOver(false);
          void upload([...event.dataTransfer.files]);
        }}
        disabled={busy}
        className={cn(
          "flex flex-col items-center gap-2 rounded-2xl border-2 border-dashed px-6 py-10 text-center transition-colors disabled:opacity-60",
          over ? "border-ink bg-lime-wash" : "border-line-strong bg-surface hover:border-ink",
        )}
      >
        <Upload className="size-6 text-muted" aria-hidden />
        <span className="text-base font-medium text-ink">Drop in all your clips</span>
        <span className="max-w-sm text-sm leading-relaxed text-muted">
          A-roll and B-roll together. Clips with speech are transcribed and matched to the script by what
          you say.
        </span>
      </button>
      <input
        ref={input}
        type="file"
        accept="video/*"
        multiple
        hidden
        onChange={(event) => {
          void upload([...(event.target.files ?? [])]);
          event.target.value = "";
        }}
      />
      {items.length ? (
        <ul className="flex flex-col gap-1.5" aria-live="polite">
          {items.map((item, index) => (
            <li key={`${item.name}-${index}`} className="flex items-center gap-3 rounded-xl bg-wash px-3 py-2 text-sm">
              {item.state === "done" ? (
                <CircleCheck className="size-4 shrink-0 text-lime-deep" aria-hidden />
              ) : item.state === "error" ? (
                <CircleAlert className="size-4 shrink-0 text-coral-deep" aria-hidden />
              ) : (
                <LoaderCircle className={cn("size-4 shrink-0 text-muted", item.state === "uploading" && "animate-spin")} aria-hidden />
              )}
              <span className="min-w-0 flex-1 truncate text-ink">{item.name}</span>
              <span className="font-mono text-xs text-muted">
                {item.state === "error" ? item.error : item.state === "done" ? "Uploaded" : `${Math.round(item.progress * 100)}%`}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
