import "server-only";
import { env } from "@/lib/env";
import { graphRequest } from "./graph";
import type { IgAccount } from "./types";

// Facebook Login, not Instagram Login: trending audio and competitor data are
// only available on this path.
const SCOPES = [
  "instagram_basic",
  "instagram_content_publish",
  "instagram_manage_insights",
  "pages_show_list",
  "pages_read_engagement",
  "business_management",
];

function redirectUri(): string {
  return `${env.appUrl}/auth/instagram/callback`;
}

export function facebookLoginUrl(state: string): string | null {
  const meta = env.meta;
  if (!meta) return null;
  const params = new URLSearchParams({
    client_id: meta.appId,
    redirect_uri: redirectUri(),
    state,
    response_type: "code",
    scope: SCOPES.join(","),
  });
  return `https://www.facebook.com/${meta.graphVersion}/dialog/oauth?${params}`;
}

export type StoredTokens = { userToken: string; expiresAt: number | null };

/** Trades the login code for a long-lived (about 60 days) user token. */
export async function exchangeFacebookCode(code: string): Promise<StoredTokens> {
  const meta = env.meta;
  if (!meta) throw new Error("Instagram is not configured.");
  const short = await graphRequest<{ access_token: string }>(meta.graphVersion, "GET", "oauth/access_token", {
    client_id: meta.appId,
    client_secret: meta.appSecret,
    redirect_uri: redirectUri(),
    code,
  });
  const long = await graphRequest<{ access_token: string; expires_in?: number }>(
    meta.graphVersion,
    "GET",
    "oauth/access_token",
    {
      grant_type: "fb_exchange_token",
      client_id: meta.appId,
      client_secret: meta.appSecret,
      fb_exchange_token: short.access_token,
    },
  );
  return {
    userToken: long.access_token,
    expiresAt: long.expires_in ? Date.now() + long.expires_in * 1000 : null,
  };
}

export type AccountCheck =
  | { status: "ok"; account: IgAccount }
  /** The Facebook user manages no Pages at all. */
  | { status: "no_page" }
  /** There are Pages, but none has a professional Instagram account linked. */
  | { status: "no_instagram"; pages: string[] };

/** Finds the Instagram Business or Creator account linked to one of the user's Facebook Pages. */
export async function findInstagramAccount(userToken: string): Promise<AccountCheck> {
  const meta = env.meta;
  if (!meta) throw new Error("Instagram is not configured.");
  const response = await graphRequest<{
    data?: Array<{
      id: string;
      name?: string;
      instagram_business_account?: { id: string; username?: string; followers_count?: number };
    }>;
  }>(meta.graphVersion, "GET", "me/accounts", {
    fields: "id,name,instagram_business_account{id,username,followers_count}",
    access_token: userToken,
  });
  const pages = response.data ?? [];
  if (pages.length === 0) return { status: "no_page" };
  const linked = pages.find((page) => page.instagram_business_account);
  if (!linked?.instagram_business_account) {
    return { status: "no_instagram", pages: pages.map((page) => page.name ?? page.id) };
  }
  return {
    status: "ok",
    account: {
      igUserId: linked.instagram_business_account.id,
      username: linked.instagram_business_account.username ?? "",
      followers: linked.instagram_business_account.followers_count ?? null,
      fbPageId: linked.id,
    },
  };
}
