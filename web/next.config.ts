import type { NextConfig } from "next";

// Extra hostnames allowed to load dev-only assets, comma-separated. Needed when a
// phone opens the dev server through a hostname not covered below.
const extraDevOrigins = (process.env.LOOP_DEV_ORIGINS ?? "")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // We keep agent instructions in CLAUDE.md, so stop `next dev` from
  // generating/re-adding an AGENTS.md file.
  agentRules: false,
  // The embedded Postgres (PGlite) loads its own WASM and data files from
  // node_modules, so it must not be bundled. passkit-generator and node-forge
  // are plain Node libraries used only on the server.
  serverExternalPackages: ["@electric-sql/pglite", "passkit-generator", "node-forge"],
  // The landing page's device screenshots are mostly text, which softens at the default 75.
  images: { qualities: [75, 90] },
  // Campaigns became Promotions. Keep old links and bookmarks working, query string included.
  async redirects() {
    return [
      { source: "/dashboard/campaigns", destination: "/dashboard/promotions", permanent: true },
      { source: "/dashboard/campaigns/:path*", destination: "/dashboard/promotions/:path*", permanent: true },
    ];
  },
  // SQL migrations are read from disk at startup, so ship them with the server.
  outputFileTracingIncludes: {
    "/**": ["./drizzle/**/*"],
  },
  // The tap flow has to be tried on a real phone. Under `next dev` that means the
  // phone reaches this machine over the local network or a tunnel, which Next blocks
  // by default. Development only; production builds ignore this.
  allowedDevOrigins: [
    "192.168.*.*",
    "10.*.*.*",
    "172.*.*.*",
    "*.local",
    "*.ngrok-free.app",
    "*.ngrok-free.dev",
    "*.ngrok.app",
    "*.ngrok.dev",
    "*.ngrok.io",
    "*.trycloudflare.com",
    ...extraDevOrigins,
  ],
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
