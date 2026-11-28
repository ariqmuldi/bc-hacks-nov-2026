import "server-only";
import http2 from "node:http2";
import type { SecureClientSessionOptions } from "node:http2";

export type ApnsResponse = { status: number; body: string };

/** Opens one HTTP/2 connection to APNs, sends every request over it, then closes it. */
export async function apnsSend(
  origin: string,
  options: SecureClientSessionOptions,
  requests: Array<{ path: string; headers: Record<string, string>; body: string }>,
): Promise<ApnsResponse[]> {
  const session = http2.connect(origin, options);
  const failure = new Promise<never>((_, reject) => {
    session.once("error", reject);
  });
  // The rejection is handled by whichever request is racing it; don't crash if none is.
  failure.catch(() => {});

  const send = (request: { path: string; headers: Record<string, string>; body: string }) =>
    new Promise<ApnsResponse>((resolve, reject) => {
      const stream = session.request({ ":method": "POST", ":path": request.path, ...request.headers });
      let status = 0;
      let body = "";
      stream.setEncoding("utf8");
      stream.on("response", (headers) => {
        status = Number(headers[":status"] ?? 0);
      });
      stream.on("data", (chunk: string) => {
        body += chunk;
      });
      stream.on("end", () => resolve({ status, body }));
      stream.on("error", reject);
      stream.setTimeout(10_000, () => stream.close(http2.constants.NGHTTP2_CANCEL));
      stream.end(request.body);
    });

  try {
    return await Promise.race([Promise.all(requests.map(send)), failure]);
  } finally {
    session.close();
  }
}
