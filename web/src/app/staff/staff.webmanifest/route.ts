/**
 * Web app manifest for staff mode, so it can be added to a counter device's home
 * screen and open full screen. It has no `start_url` on purpose: browsers then start
 * the installed app at the page it was installed from (/staff/<business>).
 */
export function GET() {
  return Response.json(
    {
      name: "Loop Staff",
      short_name: "Loop Staff",
      description: "Stamp cards, redeem rewards and look up customers at the counter.",
      display: "standalone",
      orientation: "portrait",
      background_color: "#f6f5f1",
      theme_color: "#f6f5f1",
      icons: [{ src: "/staff/app-icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" }],
    },
    { headers: { "content-type": "application/manifest+json" } },
  );
}
