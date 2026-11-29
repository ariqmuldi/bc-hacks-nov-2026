const ICON = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">
  <rect width="32" height="32" rx="9" fill="#ff5a30"/>
  <path d="M21.5 10.2a8 8 0 1 0 2.4 6.6" fill="none" stroke="#ffffff" stroke-width="3.2" stroke-linecap="round"/>
  <circle cx="23.2" cy="11.4" r="2.6" fill="#ffffff"/>
</svg>`;

/** The Loop mark as an app icon for the staff-mode home-screen install. */
export function GET() {
  return new Response(ICON, {
    headers: { "content-type": "image/svg+xml", "cache-control": "public, max-age=86400" },
  });
}
