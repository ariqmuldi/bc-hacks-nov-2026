import "server-only";
import { decryptJson } from "@/lib/crypto";
import type { Creator } from "@/lib/db/schema";
import { env } from "@/lib/env";
import { GraphInstagramClient } from "./graph";
import type { StoredTokens } from "./oauth";
import { SimulatedInstagramClient } from "./simulated";
import type { InstagramClient } from "./types";

const SIM_PREFIX = "sim_";

export function simulatedUserId(personaKey: string): string {
  return `${SIM_PREFIX}${personaKey}`;
}

export function personaKeyOf(creator: Pick<Creator, "igUserId">): string | null {
  return creator.igUserId?.startsWith(SIM_PREFIX) ? creator.igUserId.slice(SIM_PREFIX.length) : null;
}

/** The Instagram client for a creator: the Graph API when connected for real, otherwise the simulator. */
export function instagramFor(creator: Creator): InstagramClient {
  const meta = env.meta;
  if (creator.igMode === "live" && meta && creator.igUserId && creator.tokensEnc) {
    const tokens = decryptJson<StoredTokens>(creator.tokensEnc);
    if (tokens?.userToken) {
      return new GraphInstagramClient(creator.igUserId, tokens.userToken, meta.graphVersion);
    }
  }
  return new SimulatedInstagramClient(creator.id, personaKeyOf(creator));
}

export type { InstagramClient } from "./types";
