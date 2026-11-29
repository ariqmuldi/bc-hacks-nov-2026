import "server-only";
import { and, desc, eq, isNull } from "drizzle-orm";
import { db } from "@/lib/db";
import { creators, notifications, type Notification } from "@/lib/db/schema";
import { env } from "@/lib/env";
import { newId } from "@/lib/ids";
import { APP_NAME } from "@/types/domain";

type NotifyInput = {
  kind: Notification["kind"];
  title: string;
  body?: string;
  href?: string | null;
  externalUrl?: string | null;
  /** Also send it by email when an email provider is configured. */
  email?: boolean;
};

export async function notify(creatorId: string, input: NotifyInput): Promise<void> {
  await db.insert(notifications).values({
    id: newId("ntf"),
    creatorId,
    kind: input.kind,
    title: input.title,
    body: input.body ?? "",
    href: input.href ?? null,
    externalUrl: input.externalUrl ?? null,
  });
  const resend = env.resend;
  if (!input.email || !resend) return;
  const [creator] = await db.select({ email: creators.email }).from(creators).where(eq(creators.id, creatorId));
  if (!creator || creator.email.endsWith(".local")) return;
  const link = input.externalUrl ?? (input.href ? `${env.appUrl}${input.href}` : env.appUrl);
  await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { authorization: `Bearer ${resend.apiKey}`, "content-type": "application/json" },
    body: JSON.stringify({
      from: resend.from,
      to: [creator.email],
      subject: input.title,
      text: `${input.title}\n\n${input.body ?? ""}\n\n${link}\n\n${APP_NAME}`,
    }),
  }).catch((error: unknown) => console.warn("[notify] email failed", error));
}

export async function listNotifications(creatorId: string, limit = 30): Promise<Notification[]> {
  return db
    .select()
    .from(notifications)
    .where(eq(notifications.creatorId, creatorId))
    .orderBy(desc(notifications.createdAt))
    .limit(limit);
}

export async function unreadCount(creatorId: string): Promise<number> {
  const rows = await db
    .select({ id: notifications.id })
    .from(notifications)
    .where(and(eq(notifications.creatorId, creatorId), isNull(notifications.readAt)));
  return rows.length;
}

export async function markAllRead(creatorId: string): Promise<void> {
  await db
    .update(notifications)
    .set({ readAt: new Date() })
    .where(and(eq(notifications.creatorId, creatorId), isNull(notifications.readAt)));
}
