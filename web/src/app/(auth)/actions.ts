"use server";

import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { z } from "zod";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { createSession, destroySession } from "@/lib/auth/session";
import { getDb } from "@/lib/db/client";
import { users } from "@/lib/db/schema";
import { DEMO_OWNER } from "@/lib/db/seed-data";
import { newId } from "@/lib/ids";
import { getClientIp } from "@/lib/request";
import { consumeRateLimit } from "@/lib/services/rate-limit";

export type AuthState = { error?: string; fields?: Record<string, string> } | null;

const loginSchema = z.object({
  email: z.email("Enter a valid email address."),
  password: z.string().min(1, "Enter your password."),
});

const signupSchema = z.object({
  name: z.string().trim().min(2, "Enter your name."),
  email: z.email("Enter a valid email address."),
  password: z.string().min(8, "Use at least 8 characters."),
});

function fieldErrors(error: z.ZodError): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "form");
    fields[key] ??= issue.message;
  }
  return fields;
}

/** Only allow redirects back into this app. */
function safeNext(value: FormDataEntryValue | null): string {
  const next = typeof value === "string" ? value : "";
  return next.startsWith("/") && !next.startsWith("//") ? next : "/dashboard";
}

export async function login(_previous: AuthState, formData: FormData): Promise<AuthState> {
  const parsed = loginSchema.safeParse({ email: formData.get("email"), password: formData.get("password") });
  if (!parsed.success) return { fields: fieldErrors(parsed.error) };
  const email = parsed.data.email.toLowerCase();

  const db = await getDb();
  const limit = await consumeRateLimit(db, `login:${email}:${await getClientIp()}`, 10, 600);
  if (!limit.allowed) {
    return { error: `Too many attempts. Try again in ${Math.ceil(limit.retryAfterSeconds / 60)} minutes.` };
  }

  const [user] = await db.select().from(users).where(eq(users.email, email)).limit(1);
  const valid = user ? await verifyPassword(parsed.data.password, user.passwordHash) : false;
  if (!user || !valid) return { error: "That email and password don't match." };

  await createSession(user.id);
  redirect(safeNext(formData.get("next")));
}

export async function signup(_previous: AuthState, formData: FormData): Promise<AuthState> {
  const parsed = signupSchema.safeParse({
    name: formData.get("name"),
    email: formData.get("email"),
    password: formData.get("password"),
  });
  if (!parsed.success) return { fields: fieldErrors(parsed.error) };
  const email = parsed.data.email.toLowerCase();

  const db = await getDb();
  const limit = await consumeRateLimit(db, `signup:${await getClientIp()}`, 10, 3600);
  if (!limit.allowed) return { error: "Too many sign-ups from this network. Try again later." };

  const [existing] = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
  if (existing) return { fields: { email: "An account with this email already exists. Sign in instead." } };

  const id = newId("usr");
  await db.insert(users).values({
    id,
    email,
    name: parsed.data.name,
    passwordHash: await hashPassword(parsed.data.password),
  });
  await createSession(id);
  redirect("/onboarding");
}

/** One-click sign-in to the seeded demo café, so visitors can look around without an account. */
export async function demoLogin(): Promise<void> {
  const db = await getDb();
  const [user] = await db.select({ id: users.id }).from(users).where(eq(users.email, DEMO_OWNER.email)).limit(1);
  if (!user) redirect("/login?demo=missing");
  await createSession(user.id);
  redirect("/dashboard");
}

export async function logout(): Promise<void> {
  await destroySession();
  redirect("/");
}
