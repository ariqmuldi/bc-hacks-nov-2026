import { eq } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { businesses } from "@/lib/db/schema";
import { renderLogoPng } from "@/lib/wallet/pass-images";

type Context = { params: Promise<{ id: string }> };

/**
 * A business's logo as an image: the uploaded file when it is a PNG or JPEG,
 * otherwise a PNG drawn from the logo or monogram. Public, like the logo itself.
 * `?tier=vip` serves the VIP card's logo instead.
 */
export async function GET(request: Request, { params }: Context) {
  const { id } = await params;
  const vip = new URL(request.url).searchParams.get("tier") === "vip";
  const db = await getDb();
  const [found] = await db
    .select({ design: businesses.design, vipDesign: businesses.vipDesign })
    .from(businesses)
    .where(eq(businesses.id, id))
    .limit(1);
  if (!found) return new Response(null, { status: 404 });
  const business = { design: vip ? (found.vipDesign ?? found.design) : found.design };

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
