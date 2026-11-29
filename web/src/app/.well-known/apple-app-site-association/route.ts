import { connection } from "next/server";

/**
 * Lets iOS open tap links (/t/...) in the Loop app instead of the browser, once the
 * app ships with the Associated Domains entitlement for this domain. Needs the Apple
 * team id; without one there is nothing valid to serve.
 */
export async function GET() {
  // Read the environment at request time, not at build time.
  await connection();
  const teamId = process.env.APPLE_TEAM_ID ?? process.env.APNS_TEAM_ID;
  if (!teamId) return new Response(null, { status: 404 });
  const bundleId = process.env.APNS_BUNDLE_ID ?? "com.loop.app";
  return Response.json(
    {
      applinks: {
        details: [{ appIDs: [`${teamId}.${bundleId}`], components: [{ "/": "/t/*", comment: "Tap links" }] }],
      },
    },
    { headers: { "cache-control": "public, max-age=3600" } },
  );
}
