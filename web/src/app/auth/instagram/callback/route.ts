import type { NextRequest } from "next/server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getCurrentCreator } from "@/lib/auth/session";
import { exchangeFacebookCode, findInstagramAccount } from "@/lib/instagram/oauth";
import { connectLive } from "@/lib/services/onboarding";

type Outcome = "ok" | "no_page" | "no_instagram" | "failed";

// Where Facebook sends the creator back to. Checks that the account is an
// Instagram Business or Creator account linked to a Facebook Page, and sends
// them to a fix-it walkthrough when it isn't.
export async function GET(request: NextRequest) {
  const creator = await getCurrentCreator();
  if (!creator) redirect("/sign-in");

  const finished = creator.onboardingStep === "done";
  const home = finished ? "/profile" : "/onboarding";
  const params = request.nextUrl.searchParams;
  const store = await cookies();
  const expected = store.get("trialcut_ig_state")?.value;
  store.delete("trialcut_ig_state");

  // Facebook returns `error=access_denied` when the creator cancels or declines.
  if (params.get("error")) redirect(`${home}?ig_error=denied`);

  const code = params.get("code");
  if (!code || !expected || params.get("state") !== expected) redirect(`${home}?ig_error=failed`);

  let outcome: Outcome;
  try {
    const tokens = await exchangeFacebookCode(code);
    const check = await findInstagramAccount(tokens.userToken);
    if (check.status === "ok") {
      // Someone reconnecting after onboarding stays where they were, and
      // their reels are re-imported in the background.
      await connectLive(creator.id, check.account, tokens);
      outcome = "ok";
    } else {
      outcome = check.status;
    }
  } catch (error) {
    console.error("[auth] Instagram connection failed", error);
    outcome = "failed";
  }

  redirect(outcome === "ok" ? home : `${home}?ig_error=${outcome}`);
}
