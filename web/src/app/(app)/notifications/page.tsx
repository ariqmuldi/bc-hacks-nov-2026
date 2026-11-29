import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  Bell,
  Clapperboard,
  Ghost,
  Lightbulb,
  Send,
  TriangleAlert,
  Trophy,
  type LucideIcon,
} from "lucide-react";
import { EmptyState, Notice, PageHeader, Skeleton } from "@/components/ui/misc";
import { SubmitButton } from "@/components/ui/submit-button";
import { requireOnboardedCreator } from "@/lib/auth/session";
import type { Notification } from "@/lib/db/schema";
import { listNotifications } from "@/lib/services/notifications";
import { cn, plural, timeAgo } from "@/lib/utils";
import { markInboxRead } from "./actions";

export const metadata: Metadata = { title: "Inbox" };

const KINDS: Record<Notification["kind"], { icon: LucideIcon; label: string; tone: string }> = {
  winner: { icon: Trophy, label: "Winner", tone: "bg-lime text-ink" },
  test_posted: { icon: Send, label: "Test posted", tone: "bg-wash text-ink-soft" },
  render_done: { icon: Clapperboard, label: "Variants ready", tone: "bg-wash text-ink-soft" },
  ideas_ready: { icon: Lightbulb, label: "New ideas", tone: "bg-wash text-ink-soft" },
  faceless_ready: { icon: Ghost, label: "Faceless reel", tone: "bg-wash text-ink-soft" },
  problem: { icon: TriangleAlert, label: "Problem", tone: "bg-coral-wash text-coral-deep" },
};

export default function NotificationsPage() {
  return (
    <Suspense fallback={<InboxSkeleton />}>
      <Inbox />
    </Suspense>
  );
}

function InboxSkeleton() {
  return (
    <div className="flex flex-col gap-8" aria-busy="true" aria-label="Loading">
      <div className="flex flex-col gap-3">
        <Skeleton className="h-3 w-20" />
        <Skeleton className="h-11 w-56" />
      </div>
      <div className="flex flex-col gap-2">
        {Array.from({ length: 5 }, (_unused, index) => (
          <Skeleton key={index} className="h-20" />
        ))}
      </div>
    </div>
  );
}

async function Inbox() {
  const creator = await requireOnboardedCreator();
  const items = await listNotifications(creator.id, 60);
  const now = new Date();
  const unread = items.filter((item) => !item.readAt).length;
  const simulated = creator.igMode === "simulated";

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        eyebrow="Inbox"
        title={unread > 0 ? `${plural(unread, "thing")} to look at` : "You're all caught up"}
        actions={
          unread > 0 ? (
            <form action={markInboxRead}>
              <SubmitButton variant="outline" pendingLabel="Marking…">
                Mark all read
              </SubmitButton>
            </form>
          ) : null
        }
      >
        Finished renders, posted tests and winners. A winner comes with a link to that reel in Instagram, where
        one tap shares it with your followers.
      </PageHeader>

      {simulated && items.some((item) => item.kind === "winner") ? (
        <Notice>
          Instagram is simulated on this account, so winners here have no real reel to open. Share them from
          the test screen instead.
        </Notice>
      ) : null}

      {items.length === 0 ? (
        <EmptyState icon={<Bell className="size-7" aria-hidden />} title="Nothing here yet">
          You&apos;ll hear from us when a batch finishes rendering, a test is posted, or a variant wins.
        </EmptyState>
      ) : (
        <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
          {items.map((item) => (
            <InboxRow key={item.id} item={item} now={now} />
          ))}
        </ul>
      )}
    </div>
  );
}

function InboxRow({ item, now }: { item: Notification; now: Date }) {
  const kind = KINDS[item.kind];
  const isUnread = !item.readAt;
  // Only ever link out to a real web address.
  const instagram = item.externalUrl?.startsWith("https://") ? item.externalUrl : null;

  return (
    <li className={cn("relative flex gap-3 px-4 py-4 sm:gap-4 sm:px-5", !isUnread && "bg-paper/60")}>
      <span className={cn("grid size-9 shrink-0 place-items-center rounded-full", kind.tone)} aria-hidden>
        <kind.icon className="size-4" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-3">
          <p className="font-mono text-[11px] tracking-[0.14em] text-muted uppercase">{kind.label}</p>
          <p className="flex shrink-0 items-center gap-2 font-mono text-xs text-muted">
            <time dateTime={item.createdAt.toISOString()}>{timeAgo(item.createdAt, now)}</time>
            {isUnread ? (
              <span className="size-2 rounded-full bg-ink">
                <span className="sr-only">Unread</span>
              </span>
            ) : null}
          </p>
        </div>
        <p className={cn("mt-1 text-[15px] leading-snug text-ink", isUnread && "font-medium")}>
          {item.href ? (
            // The link's hit area is stretched over the whole row.
            <Link
              href={item.href}
              className="after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-ink"
            >
              {item.title}
            </Link>
          ) : (
            item.title
          )}
        </p>
        {item.body ? <p className="mt-1 text-sm leading-relaxed text-muted">{item.body}</p> : null}
        {instagram ? (
          // A plain anchor: this leaves the app for the reel on instagram.com.
          <a
            href={instagram}
            target="_blank"
            rel="noopener noreferrer"
            className="relative z-10 mt-3 inline-flex h-8 items-center gap-1.5 rounded-full bg-ink px-3 text-[13px] font-medium text-paper transition-colors hover:bg-ink-soft"
          >
            Open in Instagram
            <ArrowUpRight className="size-3.5" aria-hidden />
          </a>
        ) : null}
      </div>
    </li>
  );
}
