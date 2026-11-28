import { eq } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { businesses } from "@/lib/db/schema";
import { renderLogoPng } from "@/lib/wallet/pass-images";

type Context = { params: Promise<{ id: string }> };

/**
 * A business's logo as an image: the uploaded file when it is a PNG or JPEG,
 * otherwise a PNG drawn from the logo or monogram. Public, like the logo itself.
 */
export async function GET(_request: Request, { params }: Context) {
  const { id } = await params;
  const db = await getDb();
  const [business] = await db
    .select({ design: businesses.design })
    .from(businesses)
    .where(eq(businesses.id, id))
    .limit(1);
  if (!business) return new Response(null, { status: 404 });

  const headers = { "cache-control": "public, max-age=3600" };
  const upload = /^data:(image\/(?:png|jpeg));base64,(.+)$/.exec(business.design.logoDataUrl ?? "");
  if (upload) {
    return new Response(new Uint8Array(Buffer.from(upload[2], "base64")), {
      headers: { ...headers, "content-type": upload[1] },
    });
  }
  const png = await renderLogoPng(business.design);
  return new Response(new Uint8Array(png), { headers: { ...headers, "content-type": "image/png" } });
}
