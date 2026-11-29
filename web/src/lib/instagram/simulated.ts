import "server-only";
import type { MetricTotals } from "@/types/domain";
import { personaByKey, type Persona, type PersonaPost } from "./personas";
import { gaussian, hookEffect, pick, rng, simulateMetrics } from "./simulation";
import type {
  IgAudio,
  IgCompetitorPost,
  IgDiscovery,
  IgReel,
  InsightContext,
  InstagramClient,
  PublishInput,
  PublishResult,
} from "./types";

const DAY = 24 * 60 * 60 * 1000;

// Made-up tracks. The real list comes from Meta's audio endpoint.
const TRACKS: IgAudio[] = [
  { audioId: "sim_audio_01", title: "Paper Kites at Noon", artist: "Marlow Finch", durationMs: 142000, audioType: "music" },
  { audioId: "sim_audio_02", title: "Slow Motion Sunday", artist: "The Halden Set", durationMs: 171000, audioType: "music" },
  { audioId: "sim_audio_03", title: "Left on Read (Sped Up)", artist: "Juno Vale", durationMs: 96000, audioType: "music" },
  { audioId: "sim_audio_04", title: "Corner Store Jazz", artist: "Okafor & Lind", durationMs: 188000, audioType: "music" },
  { audioId: "sim_audio_05", title: "Tiny Wins", artist: "Pela", durationMs: 121000, audioType: "music" },
  { audioId: "sim_audio_06", title: "Rooftop Static", artist: "Night Ferry", durationMs: 203000, audioType: "music" },
];

function caption(post: PersonaPost, persona: Persona, random: () => number): string {
  const tags = [...persona.hashtags].sort(() => random() - 0.5).slice(0, 3).join(" ");
  return `${post.hook}\n${post.body}\n\n${tags}`;
}

function rates(views: number, quality: number, random: () => number): Omit<MetricTotals, "views" | "skipRate" | "watchTimeSec"> {
  return {
    reach: Math.round(views * (0.74 + random() * 0.12)),
    likes: Math.round(views * Math.max(0.012, 0.05 + quality * 0.03 + gaussian(random) * 0.008)),
    comments: Math.round(views * Math.max(0.0008, 0.0045 + gaussian(random) * 0.0012)),
    shares: Math.round(views * Math.max(0.001, 0.01 + quality * 0.012 + gaussian(random) * 0.003)),
    saves: Math.round(views * Math.max(0.002, 0.014 + quality * 0.012 + gaussian(random) * 0.004)),
  };
}

/** Stands in for Instagram when no Meta app is configured. Deterministic per creator. */
export class SimulatedInstagramClient implements InstagramClient {
  readonly mode = "simulated" as const;
  private readonly persona: Persona;

  constructor(
    private readonly creatorId: string,
    personaKey: string | null,
  ) {
    this.persona = personaByKey(personaKey);
  }

  async listReels(limit: number): Promise<IgReel[]> {
    const random = rng(`${this.creatorId}:reels`);
    const topicLean = new Map<string, number>();
    for (const post of this.persona.posts) {
      if (!topicLean.has(post.topic)) topicLean.set(post.topic, (random() - 0.5) * 0.5);
    }
    const now = Date.now();
    const reels: IgReel[] = [];
    for (let index = 0; index < limit; index += 1) {
      const post = this.persona.posts[index % this.persona.posts.length];
      const round = Math.floor(index / this.persona.posts.length);
      const hook = round === 0 ? post.hook : `${post.hook.replace(/[.?!]$/, "")} (part ${round + 1})`;
      const quality =
        (topicLean.get(post.topic) ?? 0) +
        hookEffect(this.creatorId, `script:${post.hookType}`, post.hookType) * 1.6 +
        gaussian(random) * 0.42;
      const views = Math.max(300, Math.round(this.persona.medianViews * Math.exp(quality)));
      const durationSec = Math.round(18 + random() * 26);
      reels.push({
        igMediaId: `sim_reel_${this.creatorId}_${index}`,
        caption: caption({ ...post, hook }, this.persona, random),
        permalink: null,
        thumbnailUrl: null,
        postedAt: new Date(now - (index * 1.4 + random()) * DAY),
        durationSec,
        transcript: `${/[.?!]$/.test(hook) ? hook : `${hook}.`} ${post.body}`,
        labels: { topic: post.topic, format: post.format, hookType: post.hookType },
        metrics: {
          views,
          ...rates(views, quality, random),
          skipRate: Number(Math.min(0.8, Math.max(0.12, 0.44 - quality * 0.12 + gaussian(random) * 0.04)).toFixed(3)),
          watchTimeSec: Number((durationSec * Math.min(0.92, Math.max(0.25, 0.5 + quality * 0.14))).toFixed(1)),
        },
      });
    }
    return reels;
  }

  async discover(username: string): Promise<IgDiscovery> {
    const handle = username.toLowerCase();
    if (/private|personal/.test(handle)) {
      return {
        ok: false,
        username: handle,
        reason: "Instagram returned nothing. The account is private, personal or age-gated.",
      };
    }
    const random = rng(`discover:${handle}`);
    const followers = Math.round(4000 * Math.exp(random() * 4.4));
    const medianViews = Math.round(followers * (0.18 + random() * 0.5));
    const now = Date.now();
    const posts: IgCompetitorPost[] = [];
    const count = 20 + Math.floor(random() * 8);
    const outliers = new Set([Math.floor(random() * count), Math.floor(random() * count), Math.floor(random() * count)]);
    for (let index = 0; index < count; index += 1) {
      const post = pick(random, this.persona.competitorPosts);
      const boost = outliers.has(index) ? 1.4 + random() * 1.3 : 0;
      const views = Math.max(200, Math.round(medianViews * Math.exp(gaussian(random) * 0.45 + boost)));
      posts.push({
        igMediaId: `sim_${handle}_${index}`,
        caption: caption(post, this.persona, random),
        permalink: `https://www.instagram.com/${handle}/`,
        postedAt: new Date(now - (index * 1.15 + random() * 0.9) * DAY),
        views,
        likes: Math.round(views * (0.035 + random() * 0.04)),
        comments: Math.round(views * (0.002 + random() * 0.004)),
      });
    }
    return { ok: true, username: handle, followers, posts };
  }

  async trendingAudio(): Promise<IgAudio[]> {
    return TRACKS;
  }

  async publishTrialReel(input: PublishInput): Promise<PublishResult> {
    return {
      igContainerId: `sim_container_${input.reference}`,
      igMediaId: `sim_media_${input.reference}`,
      permalink: null,
    };
  }

  async insights(_igMediaId: string, context: InsightContext): Promise<MetricTotals> {
    return simulateMetrics({ creatorId: this.creatorId, ...context });
  }
}
