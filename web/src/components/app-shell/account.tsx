import Link from "next/link";
import { Bell, LogOut } from "lucide-react";
import { signOut } from "@/app/(auth)/sign-in/actions";
import { requireOnboardedCreator } from "@/lib/auth/session";
import { unreadCount } from "@/lib/services/notifications";
import { cn } from "@/lib/utils";

/** The inbox link with its unread count. Reads the session, so it renders inside a Suspense boundary. */
export async function InboxLink({ compact }: { compact?: boolean }) {
  const creator = await requireOnboardedCreator();
  const unread = await unreadCount(creator.id);
  return (
    <Link
      href="/notifications"
      className={cn(
        "relative flex items-center gap-3 rounded-xl text-[15px] font-medium text-ink-soft transition-colors hover:bg-wash hover:text-ink",
        compact ? "p-2" : "px-3 py-2",
      )}
    >
      <Bell className="size-[18px]" strokeWidth={1.9} aria-hidden />
      {compact ? <span className="sr-only">Inbox</span> : "Inbox"}
      {unread > 0 ? (
        <span
          className={cn(
            "grid min-w-5 place-items-center rounded-full bg-lime px-1.5 font-mono text-[11px] leading-5 text-ink",
            compact ? "absolute -top-0.5 -right-0.5" : "ml-auto",
          )}
        >
          {unread}
          <span className="sr-only"> unread</span>
        </span>
      ) : null}
    </Link>
  );
}

export async function AccountBadge() {
  const creator = await requireOnboardedCreator();
  const name = creator.name ?? creator.email.split("@")[0];
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-line bg-surface p-2.5">
      <span className="grid size-9 shrink-0 place-items-center rounded-full bg-lime font-display text-lg text-ink" aria-hidden>
        {name[0]?.toUpperCase()}
      </span>
      <div className="min-w-0 flex-1 leading-tight">
        <p className="truncate text-sm font-medium text-ink">{name}</p>
        <p className="truncate text-xs text-muted">
          {creator.igUsername ? `@${creator.igUsername}` : "No Instagram"}
          {creator.igMode === "simulated" ? " · simulated" : ""}
        </p>
      </div>
      <form action={signOut}>
        <button
          type="submit"
          className="grid size-8 place-items-center rounded-lg text-muted transition-colors hover:bg-wash hover:text-ink"
          aria-label="Sign out"
        >
          <LogOut className="size-4" aria-hidden />
        </button>
      </form>
    </div>
  );
}
