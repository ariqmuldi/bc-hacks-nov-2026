import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { googleAuthUrl } from "@/lib/auth/google";
import { randomToken } from "@/lib/crypto";

export async function GET() {
  const state = randomToken(16);
  const url = googleAuthUrl(state);
  if (!url) redirect("/sign-in?error=google_not_configured");

  (await cookies()).set("trialcut_oauth_state", state, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 600,
  });
  redirect(url);
}
