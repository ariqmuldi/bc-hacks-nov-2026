import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getCurrentCreator } from "@/lib/auth/session";
import { randomToken } from "@/lib/crypto";
import { facebookLoginUrl } from "@/lib/instagram/oauth";

// Starts Facebook Login for the signed-in creator. Instagram is connected this
// way, not through Instagram Login, because trending audio and competitor data
// are only available on this path.
export async function GET() {
  const creator = await getCurrentCreator();
  if (!creator) redirect("/sign-in");

  const state = randomToken(16);
  const url = facebookLoginUrl(state);
  if (!url) {
    redirect(`${creator.onboardingStep === "done" ? "/profile" : "/onboarding"}?ig_error=not_configured`);
  }

  (await cookies()).set("trialcut_ig_state", state, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 600,
  });
  redirect(url);
}
