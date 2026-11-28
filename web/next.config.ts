import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // We keep agent instructions in CLAUDE.md, so stop `next dev` from
  // generating/re-adding an AGENTS.md file.
  agentRules: false,
  // Lets a second server run next to `npm run dev` (for example an automated
  // check on another port) without the two fighting over the same build folder.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  // Native and WASM packages that must be loaded by Node, not bundled.
  serverExternalPackages: ["@electric-sql/pglite", "@napi-rs/canvas", "postgres"],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
