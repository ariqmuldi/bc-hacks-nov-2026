import "server-only";
import type { MetricTotals } from "@/types/domain";
import type {
  IgAudio,
  IgCompetitorPost,
  IgDiscovery,
  IgReel,
  InstagramClient,
  PublishInput,
  PublishResult,
} from "./types";

// The real thing: Instagram API with Facebook Login, on graph.facebook.com.
// Written against Meta's reference pages (IG User Media, Business Discovery,
// Media Insights, Audio API). It has not been run against a live account yet.

export class GraphError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: number | null,
    readonly subcode: number | null,
  ) {
    super(message);
  }
}

type GraphErrorBody = { error?: { message?: string; code?: number; error_subcode?: number } };

export async function graphRequest<T>(
  version: string,
  method: "GET" | "POST",
  path: string,
  params: Record<string, string>,
): Promise<T> {
  const url = new URL(`https://graph.facebook.com/${version}/${path.replace(/^\//, "")}`);
  const init: RequestInit = { method };
  if (method === "GET") {
    for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  } else {
    init.body = new URLSearchParams(params);
  }
  const response = await fetch(url, init);
  const body = (await response.json().catch(() => ({}))) as T & GraphErrorBody;
  if (!response.ok || body.error) {
    const error = body.error ?? {};
    throw new GraphError(
      error.message ?? `Graph API request failed with status ${response.status}.`,
      response.status,
      error.code ?? null,
      error.error_subcode ?? null,
    );
  }
  return body;
}

type MediaNode = {
  id: string;
  caption?: string;
  media_product_type?: string;
  media_type?: string;
  permalink?: string;
  thumbnail_url?: string;
  timestamp?: string;
  like_count?: number;
  comments_count?: number;
  view_count?: number;
};

type InsightsResponse = { data?: Array<{ name: string; values?: Array<{ value?: number }> }> };

const CORE_METRICS = ["views", "reach", "likes", "comments", "shares", "saved"];
// Meta marks these as estimated or in development, so each is asked for on its
// own and a failure only loses that one number.
const OPTIONAL_METRICS = ["ig_reels_avg_watch_time", "reels_skip_rate"];

async function inBatches<T, R>(items: T[], size: number, run: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = [];
  for (let start = 0; start < items.length; start += size) {
    results.push(...(await Promise.all(items.slice(start, start + size).map(run))));
  }
  return results;
}

export class GraphInstagramClient implements InstagramClient {
  readonly mode = "live" as const;

  constructor(
    private readonly igUserId: string,
    private readonly accessToken: string,
    private readonly version: string,
  ) {}

  private get<T>(path: string, params: Record<string, string> = {}): Promise<T> {
    return graphRequest<T>(this.version, "GET", path, { ...params, access_token: this.accessToken });
  }

  private post<T>(path: string, params: Record<string, string> = {}): Promise<T> {
    return graphRequest<T>(this.version, "POST", path, { ...params, access_token: this.accessToken });
  }

  private async readInsights(igMediaId: string): Promise<Partial<Record<string, number>>> {
    const values: Partial<Record<string, number>> = {};
    const read = async (metrics: string[]) => {
      const response = await this.get<InsightsResponse>(`${igMediaId}/insights`, {
        metric: metrics.join(","),
      });
      for (const entry of response.data ?? []) {
        const value = entry.values?.[0]?.value;
        if (typeof value === "number") values[entry.name] = value;
      }
    };
    await read(CORE_METRICS).catch(() => undefined);
    for (const metric of OPTIONAL_METRICS) await read([metric]).catch(() => undefined);
    return values;
  }

  private toTotals(values: Partial<Record<string, number>>, fallback?: MediaNode): MetricTotals {
    const skip = values.reels_skip_rate ?? 0;
    return {
      views: values.views ?? fallback?.view_count ?? 0,
      reach: values.reach ?? 0,
      likes: values.likes ?? fallback?.like_count ?? 0,
      comments: values.comments ?? fallback?.comments_count ?? 0,
      shares: values.shares ?? 0,
      saves: values.saved ?? 0,
      // Reported as a percentage. Stored as a 0 to 1 share.
      skipRate: skip > 1 ? skip / 100 : skip,
      // Reported in milliseconds.
      watchTimeSec: (values.ig_reels_avg_watch_time ?? 0) / 1000,
    };
  }

  async listReels(limit: number): Promise<IgReel[]> {
    const nodes: MediaNode[] = [];
    let after: string | undefined;
    // Reels are mixed in with other posts, so read a few pages if needed.
    for (let page = 0; page < 5 && nodes.length < limit; page += 1) {
      const response = await this.get<{ data?: MediaNode[]; paging?: { cursors?: { after?: string } } }>(
        `${this.igUserId}/media`,
        {
          fields: "id,caption,media_type,media_product_type,permalink,thumbnail_url,timestamp,like_count,comments_count",
          limit: "50",
          ...(after ? { after } : {}),
        },
      );
      nodes.push(...(response.data ?? []).filter((node) => node.media_product_type === "REELS"));
      after = response.paging?.cursors?.after;
      if (!after) break;
    }
    return inBatches(nodes.slice(0, limit), 5, async (node) => ({
      igMediaId: node.id,
      caption: node.caption ?? "",
      permalink: node.permalink ?? null,
      thumbnailUrl: node.thumbnail_url ?? null,
      postedAt: node.timestamp ? new Date(node.timestamp) : new Date(),
      durationSec: null,
      transcript: null,
      metrics: this.toTotals(await this.readInsights(node.id), node),
    }));
  }

  async discover(username: string): Promise<IgDiscovery> {
    const handle = username.replace(/^@/, "").toLowerCase();
    if (!/^[a-z0-9._]{1,30}$/.test(handle)) {
      return { ok: false, username: handle, reason: "That isn't a valid Instagram username." };
    }
    const fields =
      `business_discovery.username(${handle}){followers_count,media_count,` +
      "media.limit(40){id,caption,comments_count,like_count,view_count,media_type,media_product_type,permalink,timestamp}}";
    try {
      const response = await this.get<{
        business_discovery?: { followers_count?: number; media?: { data?: MediaNode[] } };
      }>(this.igUserId, { fields });
      const discovered = response.business_discovery;
      if (!discovered) {
        return {
          ok: false,
          username: handle,
          reason: "Instagram returned nothing. The account may be age-gated.",
        };
      }
      const posts: IgCompetitorPost[] = (discovered.media?.data ?? [])
        // Only videos carry a view count, and views are what outliers are scored on.
        .filter((node) => typeof node.view_count === "number" && node.timestamp)
        .map((node) => ({
          igMediaId: node.id,
          caption: node.caption ?? "",
          permalink: node.permalink ?? null,
          postedAt: new Date(node.timestamp as string),
          views: node.view_count ?? 0,
          likes: node.like_count ?? 0,
          comments: node.comments_count ?? 0,
        }));
      return { ok: true, username: handle, followers: discovered.followers_count ?? null, posts };
    } catch (error) {
      if (error instanceof GraphError && error.status < 500) {
        return {
          ok: false,
          username: handle,
          reason: "Not found, or not a Business or Creator account. Only professional accounts can be tracked.",
        };
      }
      throw error;
    }
  }

  async trendingAudio(): Promise<IgAudio[]> {
    // With no search_query the endpoint returns what is trending.
    const response = await this.get<{
      audio?: Array<{ audio_id?: string; title?: string; display_artist?: string; duration_in_ms?: number }>;
    }>("ig_audio", { audio_type: "music", user_id: this.igUserId });
    return (response.audio ?? [])
      .filter((track) => track.audio_id && track.title)
      .map((track) => ({
        audioId: track.audio_id as string,
        title: track.title as string,
        artist: track.display_artist ?? null,
        durationMs: track.duration_in_ms ?? null,
        audioType: "music" as const,
      }));
  }

  async publishTrialReel(input: PublishInput): Promise<PublishResult> {
    if (!input.videoUrl) {
      throw new Error(
        "Instagram downloads each reel from a public URL. Set PUBLIC_BASE_URL to an address that reaches this server.",
      );
    }
    const params: Record<string, string> = {
      media_type: "REELS",
      video_url: input.videoUrl,
      caption: input.caption.slice(0, 2200),
      thumb_offset: String(Math.max(0, Math.round(input.coverAtMs))),
      trial_params: JSON.stringify({ graduation_strategy: input.graduationStrategy }),
    };
    if (input.audio) {
      params.audio_configuration = JSON.stringify({
        audio_id: input.audio.audioId,
        audio_volume: input.audio.audioVolume,
        video_volume: input.audio.videoVolume,
      });
    }
    const container = await this.post<{ id: string }>(`${this.igUserId}/media`, params);

    // Instagram fetches and transcodes the file in the background.
    const deadline = Date.now() + 5 * 60_000;
    for (;;) {
      const state = await this.get<{ status_code?: string; status?: string }>(container.id, {
        fields: "status_code,status",
      });
      if (state.status_code === "FINISHED") break;
      if (state.status_code === "ERROR" || state.status_code === "EXPIRED") {
        throw new Error(`Instagram could not process the video: ${state.status ?? state.status_code}`);
      }
      if (Date.now() > deadline) throw new Error("Instagram took too long to process the video.");
      await new Promise((resolve) => setTimeout(resolve, 5_000));
    }

    const published = await this.post<{ id: string }>(`${this.igUserId}/media_publish`, {
      creation_id: container.id,
    });
    const media = await this.get<{ permalink?: string }>(published.id, { fields: "permalink" }).catch(
      () => ({ permalink: undefined }),
    );
    return { igContainerId: container.id, igMediaId: published.id, permalink: media.permalink ?? null };
  }

  async insights(igMediaId: string): Promise<MetricTotals> {
    return this.toTotals(await this.readInsights(igMediaId));
  }
}
