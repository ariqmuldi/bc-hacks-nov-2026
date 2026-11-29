import { NextResponse } from "next/server";
import { getBusinessContext } from "@/lib/auth/dal";
import { getDb } from "@/lib/db/client";
import { exportActivityCsv } from "@/lib/services/activity";

/**
 * Downloads the business's whole event log as CSV (DASH-13). Only owners and managers
 * have a dashboard session, so staff signed in with a PIN can't reach this.
 */
export async function GET() {
  const context = await getBusinessContext();
  if (!context) return NextResponse.json({ error: "Sign in to export activity." }, { status: 401 });
  const { business } = context;
  const db = await getDb();

  const encoder = new TextEncoder();
  const chunks = exportActivityCsv(db, business);
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      // A byte-order mark makes Excel read the file as UTF-8 (names like "Café").
      controller.enqueue(encoder.encode("﻿"));
    },
    async pull(controller) {
      try {
        const next = await chunks.next();
        if (next.done) controller.close();
        else controller.enqueue(encoder.encode(next.value));
      } catch (error) {
        controller.error(error);
      }
    },
    async cancel() {
      await chunks.return(undefined);
    },
  });

  const day = new Date().toISOString().slice(0, 10);
  return new NextResponse(stream, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="${business.slug}-activity-${day}.csv"`,
      "cache-control": "no-store",
    },
  });
}
