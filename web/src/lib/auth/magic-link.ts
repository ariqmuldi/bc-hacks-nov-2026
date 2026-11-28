import "server-only";
import { and, eq, gt, isNull } from "drizzle-orm";
import { randomToken, sha256 } from "@/lib/crypto";
import { db, ensureDatabase } from "@/lib/db";
import { magicLinks } from "@/lib/db/schema";
import { env } from "@/lib/env";
import { APP_NAME } from "@/types/domain";

const FIFTEEN_MINUTES = 15 * 60 * 1000;

export type MagicLinkResult =
  | { delivery: "email" }
  /** No email provider is configured, so the link is handed back to show on screen. */
  | { delivery: "screen"; url: string };

export async function sendMagicLink(email: string): Promise<MagicLinkResult> {
  await ensureDatabase();
  const token = randomToken();
  await db.insert(magicLinks).values({
    tokenHash: sha256(token),
    email,
    expiresAt: new Date(Date.now() + FIFTEEN_MINUTES),
  });
  const url = `${env.appUrl}/auth/verify?token=${token}`;

  const resend = env.resend;
  if (!resend) {
    console.info(`[auth] Sign-in link for ${email}: ${url}`);
    return { delivery: "screen", url };
  }

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      authorization: `Bearer ${resend.apiKey}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({
      from: resend.from,
      to: [email],
      subject: `Your ${APP_NAME} sign-in link`,
      text: `Open this link to sign in to ${APP_NAME}. It works once and expires in 15 minutes.\n\n${url}\n\nIf you didn't ask for it, ignore this email.`,
    }),
  });
  if (!response.ok) {
    throw new Error(`Resend rejected the email (${response.status}): ${await response.text()}`);
  }
  return { delivery: "email" };
}

/** Marks the link used and returns the address it was sent to, or null if it is invalid. */
export async function consumeMagicLink(token: string): Promise<string | null> {
  await ensureDatabase();
  const [row] = await db
    .update(magicLinks)
    .set({ usedAt: new Date() })
    .where(
      and(
        eq(magicLinks.tokenHash, sha256(token)),
        isNull(magicLinks.usedAt),
        gt(magicLinks.expiresAt, new Date()),
      ),
    )
    .returning();
  return row?.email ?? null;
}
