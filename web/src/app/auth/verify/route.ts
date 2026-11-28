import type { NextRequest } from "next/server";
import { redirect } from "next/navigation";
import { findOrCreateCreator } from "@/lib/auth/accounts";
import { consumeMagicLink } from "@/lib/auth/magic-link";
import { createSession } from "@/lib/auth/session";

export async function GET(request: NextRequest) {
  const token = request.nextUrl.searchParams.get("token");
  const email = token ? await consumeMagicLink(token) : null;
  if (!email) redirect("/sign-in?error=link_invalid");

  const creator = await findOrCreateCreator({ email });
  await createSession(creator.id);
  redirect(creator.onboardingStep === "done" ? "/dashboard" : "/onboarding");
}
