import "server-only";
import { env } from "@/lib/env";

function redirectUri(): string {
  return `${env.appUrl}/auth/google/callback`;
}

export function googleAuthUrl(state: string): string | null {
  const google = env.google;
  if (!google) return null;
  const params = new URLSearchParams({
    client_id: google.clientId,
    redirect_uri: redirectUri(),
    response_type: "code",
    scope: "openid email profile",
    state,
    prompt: "select_account",
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params}`;
}

export type GoogleUser = { email: string; name: string | null; picture: string | null };

export async function exchangeGoogleCode(code: string): Promise<GoogleUser> {
  const google = env.google;
  if (!google) throw new Error("Google sign-in is not configured.");
  const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: google.clientId,
      client_secret: google.clientSecret,
      redirect_uri: redirectUri(),
      grant_type: "authorization_code",
    }),
  });
  if (!tokenResponse.ok) throw new Error(`Google token exchange failed (${tokenResponse.status}).`);
  const tokens = (await tokenResponse.json()) as { access_token?: string };
  if (!tokens.access_token) throw new Error("Google did not return an access token.");

  const userResponse = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
    headers: { authorization: `Bearer ${tokens.access_token}` },
  });
  if (!userResponse.ok) throw new Error(`Google profile lookup failed (${userResponse.status}).`);
  const user = (await userResponse.json()) as {
    email?: string;
    email_verified?: boolean;
    name?: string;
    picture?: string;
  };
  if (!user.email || user.email_verified === false) {
    throw new Error("That Google account has no verified email address.");
  }
  return { email: user.email, name: user.name ?? null, picture: user.picture ?? null };
}
