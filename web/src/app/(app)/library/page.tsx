import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { Film } from "lucide-react";
import { PageSkeleton } from "@/components/page-skeleton";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState, PageHeader } from "@/components/ui/misc";
import { VideoPreview } from "@/components/video-preview";
import { requireOnboardedCreator } from "@/lib/auth/session";
import type { Asset } from "@/lib/db/schema";
import { libraryAssets } from "@/lib/services/assets";
import { appUrl } from "@/lib/storage";
import { clock, plural, seconds } from "@/lib/utils";
import { ClipFooter } from "./_components/clip-footer";

export const metadata: Metadata = { title: "B-roll library" };

const SOURCE_LABELS: Record<Asset["source"], string> = {
  upload: "Your footage",
  sample: "Sample",
  stock: "Stock",
};

export default function LibraryPage() {
  return (
    <Suspense fallback={<PageSkeleton cards={6} tall />}>
      <Library />
    </Suspense>
  );
}

function nameOf(clip: Asset): string {
  return clip.description?.trim() || clip.filename;
}

async function Library() {
  const creator = await requireOnboardedCreator();
  const clips = await libraryAssets(creator.id);
  const total = clips.reduce((sum, clip) => sum + (clip.duration ?? 0), 0);
  const own = clips.filter((clip) => clip.source === "upload").length;

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        eyebrow="B-roll library"
        title="Every clip, ready to reuse"
        actions={
          <ButtonLink href="/faceless" variant="outline">
            Make a faceless reel
          </ButtonLink>
        }
      >
        Every B-roll clip you upload through a project is saved here. Faceless reels pick their background
        from this library, so the more you film, the less they lean on stock.
      </PageHeader>

      {clips.length === 0 ? (
        <EmptyState
          icon={<Film className="size-7" aria-hidden />}
          title="No B-roll yet"
          action={<ButtonLink href="/projects">Go to projects</ButtonLink>}
        >
          Upload footage in a project and any clip without speech lands here on its own.
        </EmptyState>
      ) : (
        <>
          <p className="font-mono text-xs text-muted">
            {plural(clips.length, "clip")} · {clock(total)} of footage · {own} filmed by you
          </p>
          <ul className="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            {clips.map((clip) => {
              const name = nameOf(clip);
              return (
                <li key={clip.id} className="flex flex-col gap-2.5">
                  <VideoPreview src={appUrl(clip.storageKey)} poster={appUrl(clip.thumbKey)} label={name} />
                  <ClipFooter clipId={clip.id} name={name}>
                    <p className="line-clamp-2 text-sm leading-snug font-medium text-ink">{name}</p>
                    <p className="mt-1 font-mono text-xs text-muted">
                      {seconds(clip.duration)} · {SOURCE_LABELS[clip.source]}
                    </p>
                    {clip.projectId ? (
                      <Link
                        href={`/projects/${clip.projectId}/footage`}
                        className="mt-1 inline-block text-xs text-ink-soft underline underline-offset-2 hover:text-ink"
                      >
                        See it in its project
                      </Link>
                    ) : null}
                  </ClipFooter>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </div>
  );
}
