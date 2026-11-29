import type {
  GraduationStrategy,
  HookType,
  MetricTotals,
  ReelFormat,
  VariantAxes,
} from "@/types/domain";

export type IgAccount = {
  igUserId: string;
  username: string;
  followers: number | null;
  fbPageId: string | null;
};

export type IgReel = {
  igMediaId: string;
  caption: string;
  permalink: string | null;
  thumbnailUrl: string | null;
  postedAt: Date;
  durationSec: number | null;
  metrics: MetricTotals;
  transcript: string | null;
  /** Known up front for simulated reels. Live reels are classified after import. */
  labels?: { topic: string; format: ReelFormat; hookType: HookType };
};

export type IgCompetitorPost = {
  igMediaId: string;
  caption: string;
  permalink: string | null;
  postedAt: Date;
  views: number;
  likes: number;
  comments: number;
};

export type IgDiscovery =
  | { ok: true; username: string; followers: number | null; posts: IgCompetitorPost[] }
  /** Not a professional account, age-gated, or it doesn't exist. */
  | { ok: false; username: string; reason: string };

export type IgAudio = {
  audioId: string;
  title: string;
  artist: string | null;
  durationMs: number | null;
  audioType: "music" | "original_sound";
};

export type PublishInput = {
  /** A URL Instagram's servers can download the MP4 from. Null when simulated. */
  videoUrl: string | null;
  caption: string;
  coverAtMs: number;
  graduationStrategy: GraduationStrategy;
  audio: { audioId: string; audioVolume: number; videoVolume: number } | null;
  /** Used only by the simulator, to make a stable fake media id. */
  reference: string;
};

export type PublishResult = {
  igContainerId: string | null;
  igMediaId: string;
  permalink: string | null;
};

/** What the simulator needs to produce believable numbers. The live client ignores it. */
export type InsightContext = {
  seed: string;
  hours: number;
  axes: VariantAxes;
  hookType: HookType | null;
  durationSec: number;
  baselineViews: number;
};

export interface InstagramClient {
  readonly mode: "simulated" | "live";
  /** The account's most recent reels with their lifetime metrics. */
  listReels(limit: number): Promise<IgReel[]>;
  /** Public metrics for another professional account, through Business Discovery. */
  discover(username: string): Promise<IgDiscovery>;
  /** Trending tracks Meta has cleared for third-party use. */
  trendingAudio(): Promise<IgAudio[]>;
  /** Creates the reel container with `trial_params`, waits for it to process, and publishes it. */
  publishTrialReel(input: PublishInput): Promise<PublishResult>;
  insights(igMediaId: string, context: InsightContext): Promise<MetricTotals>;
}
