import type { NextRequest } from "next/server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { findOrCreateCreator } from "@/lib/auth/accounts";
import { exchangeGoogleCode, type GoogleUser } from "@/lib/auth/google";
import { createSession } from "@/lib/auth/session";

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const store = await cookies();
  const expected = store.get("trialcut_oauth_state")?.value;
  store.delete("trialcut_oauth_state");

  const code = params.get("code");
  if (!code || !expected || params.get("state") !== expected) {
    redirect("/sign-in?error=google_failed");
  }

  let user: GoogleUser;
  try {
    user = await exchangeGoogleCode(code);
  } catch (error) {
    console.error("[auth] Google sign-in failed", error);
    redirect("/sign-in?error=google_failed");
  }

  const creator = await findOrCreateCreator({
    email: user.email,
    name: user.name,
    avatarUrl: user.picture,
  });
  await createSession(creator.id);
  redirect(creator.onboardingStep === "done" ? "/dashboard" : "/onboarding");
}
