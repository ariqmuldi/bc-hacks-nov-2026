"use server";

import { redirect } from "next/navigation";
import { isValidEmail, normalizeEmail } from "@/lib/auth/accounts";
import { sendMagicLink } from "@/lib/auth/magic-link";
import { createSession, destroySession } from "@/lib/auth/session";
import { env } from "@/lib/env";
import { ensureDemoAccount } from "@/lib/services/demo";

export type SignInState =
  | { status: "idle" }
  | { status: "sent"; email: string }
  | { status: "screen"; email: string; url: string }
  | { status: "error"; message: string };

export async function requestLink(_previous: SignInState, formData: FormData): Promise<SignInState> {
  const email = normalizeEmail(String(formData.get("email") ?? ""));
  if (!isValidEmail(email)) {
    return { status: "error", message: "That doesn't look like an email address." };
  }
  try {
    const result = await sendMagicLink(email);
    return result.delivery === "email"
      ? { status: "sent", email }
      : { status: "screen", email, url: result.url };
  } catch (error) {
    console.error("[auth] could not send sign-in link", error);
    return { status: "error", message: "We couldn't send the email. Try again in a moment." };
  }
}

/** Opens the seeded demo account, creating it the first time. */
export async function enterDemo(): Promise<void> {
  if (!env.demoLoginEnabled) redirect("/sign-in");
  const creator = await ensureDemoAccount();
  await createSession(creator.id);
  redirect("/dashboard");
}

export async function signOut(): Promise<void> {
  await destroySession();
  redirect("/");
}
