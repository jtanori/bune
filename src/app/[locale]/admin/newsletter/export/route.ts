import { db } from "@/infrastructure/db/client";
import { newsletterSubscribers } from "@/infrastructure/db/schema";
import { desc } from "drizzle-orm";
import { getCurrentUser } from "@/modules/auth/service";
import { can } from "@/modules/auth/permissions";
import { serializeSubscribersCsv } from "@/modules/marketing/newsletter-csv";

export const dynamic = "force-dynamic";

/**
 * Newsletter CSV export (ISS-117 DASH-P3-AC-03): streams `text/csv` to
 * admin-only callers (`users:manage`). The response is a ReadableStream so
 * large lists are not fully buffered. PII rule: subscriber emails are the
 * payload by design — nothing here is ever logged.
 */
export async function GET(): Promise<Response> {
  const user = await getCurrentUser();
  if (!user || !can(user.role, "users:manage")) {
    return new Response("Forbidden", { status: 403 });
  }

  const rows = await db
    .select({
      email: newsletterSubscribers.email,
      source: newsletterSubscribers.source,
      createdAt: newsletterSubscribers.createdAt,
    })
    .from(newsletterSubscribers)
    .orderBy(desc(newsletterSubscribers.createdAt));

  const csv = serializeSubscribersCsv(
    rows.map((row) => ({
      email: row.email,
      source: row.source,
      createdAt: row.createdAt,
    })),
  );

  const filename = `newsletter-subscribers-${new Date().toISOString().slice(0, 10)}.csv`;
  const encoder = new TextEncoder();
  const CHUNK_BYTES = 64 * 1024;

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const bytes = encoder.encode(csv);
      for (let offset = 0; offset < bytes.length; offset += CHUNK_BYTES) {
        controller.enqueue(bytes.slice(offset, offset + CHUNK_BYTES));
      }
      controller.close();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}
