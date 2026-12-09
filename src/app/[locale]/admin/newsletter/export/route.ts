import { getCurrentUser } from "@/modules/auth/service";
import { can } from "@/modules/auth/permissions";
import {
  isNewsletterStatus,
  type NewsletterStatus,
} from "@/modules/marketing/newsletter";
import { listNewsletterExportRows } from "@/modules/marketing/newsletter-service";
import { serializeSubscribersCsv } from "@/modules/marketing/newsletter-csv";

export const dynamic = "force-dynamic";

/**
 * Newsletter CSV export (ISS-117 DASH-P3-AC-03, lifecycle columns added by
 * ISS-127 AC-07): streams `text/csv` to admin-only callers (`users:manage`).
 *
 * The export applies the **same filters as the page** (`status`, `q`) so what an
 * operator downloads is what they were looking at — "everyone who unsubscribed
 * last quarter" is a filtered export, not a manual hunt through a full dump.
 * The response is a ReadableStream so large lists are not fully buffered.
 *
 * PII rule: subscriber emails are the payload by design — nothing here is ever
 * logged.
 */
export async function GET(request: Request): Promise<Response> {
  const user = await getCurrentUser();
  if (!user || !can(user.role, "users:manage")) {
    return new Response("Forbidden", { status: 403 });
  }

  const params = new URL(request.url).searchParams;
  const statusParam = params.get("status");
  const status: NewsletterStatus | "all" = isNewsletterStatus(statusParam) ? statusParam : "all";
  const search = params.get("q")?.trim() || undefined;

  const rows = await listNewsletterExportRows({ status, search });
  const csv = serializeSubscribersCsv(rows);

  const suffix = status === "all" ? "" : `-${status}`;
  const filename = `newsletter-subscribers${suffix}-${new Date().toISOString().slice(0, 10)}.csv`;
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
