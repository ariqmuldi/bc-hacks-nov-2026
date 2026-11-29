/** Wallet reports problems with our passes or web service here. We surface them in the server log. */
export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { logs?: unknown };
    const logs = Array.isArray(body.logs) ? body.logs.slice(0, 20) : [];
    for (const entry of logs) console.warn("[loop] Apple Wallet log:", String(entry).slice(0, 500));
  } catch {
    // Nothing useful to record.
  }
  return new Response(null, { status: 200 });
}
