import { ArrowUpRight } from "lucide-react";
import { Card } from "@/components/ui/card";
import type { OutlierPost } from "@/lib/services/competitors";
import { cn, compact, multiple, shortDate, truncate } from "@/lib/utils";

/** Splits a caption into its first line and the rest, without the trailing block of hashtags. */
function captionParts(caption: string): { lead: string; rest: string } {
  const body = caption.replace(/(\s*#[\w.]+)+\s*$/u, "").trim();
  const [first = "", ...others] = body.split(/\n+/);
  return {
    lead: truncate(first.trim() || "No caption", 160),
    rest: truncate(others.join(" ").replace(/\s+/g, " ").trim(), 240),
  };
}

type Props = { posts: OutlierPost[] };

/** The rolling 30-day feed: every tracked account's posts, strongest outlier first. */
export function OutlierFeed({ posts }: Props) {
  return (
    <ol className="flex flex-col gap-3">
      {posts.map((post) => {
        const { lead, rest } = captionParts(post.caption);
        const strong = post.outlierScore >= 3;
        return (
          <li key={post.id}>
            <Card className="flex flex-col gap-3 p-4 sm:flex-row sm:gap-5 sm:p-5">
              <div className="flex shrink-0 items-center gap-3 sm:w-24 sm:flex-col sm:items-stretch sm:gap-1.5">
                <p
                  className={cn(
                    "rounded-xl px-3 py-1.5 text-center font-mono text-2xl leading-tight tabular-nums",
                    strong ? "bg-coral-wash text-coral-deep" : "bg-wash text-ink",
                  )}
                >
                  {multiple(post.outlierScore)}
                  <span className="sr-only"> the account&apos;s median views</span>
                </p>
                <p className="font-mono text-[10px] tracking-[0.12em] text-muted uppercase sm:text-center" aria-hidden>
                  {strong ? "Outlier" : "Of median"}
                </p>
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-3">
                  <p className="truncate text-sm text-muted">
                    <span className="font-medium text-ink">@{post.username}</span> · {shortDate(post.postedAt)}
                  </p>
                  {post.permalink ? (
                    // A plain anchor on purpose: this opens the post on instagram.com.
                    <a
                      href={post.permalink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex shrink-0 items-center gap-1 text-[13px] font-medium text-ink-soft hover:text-ink hover:underline"
                    >
                      Open post
                      <ArrowUpRight className="size-3.5" aria-hidden />
                      <span className="sr-only"> by @{post.username} on Instagram</span>
                    </a>
                  ) : null}
                </div>
                <p className="mt-1.5 text-[15px] leading-snug font-medium text-ink">{lead}</p>
                {rest ? <p className="mt-1 line-clamp-2 text-sm leading-relaxed text-ink-soft">{rest}</p> : null}
                <dl className="mt-3 flex flex-wrap gap-x-5 gap-y-1 font-mono text-xs text-muted tabular-nums">
                  <div className="flex gap-1.5">
                    <dt>Views</dt>
                    <dd className="text-ink">{compact(post.views)}</dd>
                  </div>
                  <div className="flex gap-1.5">
                    <dt>Likes</dt>
                    <dd className="text-ink">{compact(post.likes)}</dd>
                  </div>
                  <div className="flex gap-1.5">
                    <dt>Comments</dt>
                    <dd className="text-ink">{compact(post.comments)}</dd>
                  </div>
                  <div className="flex gap-1.5">
                    <dt>Account median</dt>
                    <dd className="text-ink">{compact(post.accountMedian)}</dd>
                  </div>
                </dl>
              </div>
            </Card>
          </li>
        );
      })}
    </ol>
  );
}
