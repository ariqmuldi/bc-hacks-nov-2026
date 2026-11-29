import { eq } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { businesses } from "@/lib/db/schema";

type Context = { params: Promise<{ id: string }> };

/**
 * A business's card banner, for Google Wallet, which loads images by URL. Only PNG
 * and JPEG uploads are served (the formats Google accepts); anything else is a 404,
 * and the Google class leaves the banner off in that case.
 */
export async function GET(_request: Request, { params }: Context) {
  const { id } = await params;
  const db = await getDb();
  const [business] = await db
    .select({ design: businesses.design })
    .from(businesses)
    .where(eq(businesses.id, id))
    .limit(1);
  const upload = /^data:(image\/(?:png|jpeg));base64,(.+)$/.exec(business?.design.heroDataUrl ?? "");
  if (!upload) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(Buffer.from(upload[2], "base64")), {
    headers: { "cache-control": "public, max-age=3600", "content-type": upload[1] },
  });
}
