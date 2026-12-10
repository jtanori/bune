import { getCurrentUser } from "@/modules/auth/service";
import { can } from "@/modules/auth/permissions";
import { db } from "@/infrastructure/db/client";
import { adminAuditLog } from "@/infrastructure/db/schema";
import {
  CONTACT_STATUSES,
  listContactExportRows,
  serializeContactCsv,
  type ContactStatus,
} from "@/modules/contact/service";

export const dynamic = "force-dynamic";

function dateOrUndefined(value: string | null): string | undefined {
  return value && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : undefined;
}

/** Filtered CSV export, capability-gated; the filter itself is audited, not the rows. */
export async function GET(request: Request): Promise<Response> {
  const user = await getCurrentUser();
  if (!user || !can(user.role, "contact:manage")) {
    return new Response("Forbidden", { status: 403 });
  }

  const params = new URL(request.url).searchParams;
  const statusParam = params.get("status");
  const status: ContactStatus | "all" =
    statusParam && (CONTACT_STATUSES as readonly string[]).includes(statusParam)
      ? (statusParam as ContactStatus)
      : statusParam === "all"
        ? "all"
        : "open";
  const options = {
    status,
    q: params.get("q")?.trim() || undefined,
    assignedTo: params.get("assignee") || undefined,
    tag: params.get("tag")?.trim() || undefined,
    from: dateOrUndefined(params.get("from")),
    to: dateOrUndefined(params.get("to")),
    sort: params.get("sort") === "oldest" ? ("oldest" as const) : ("newest" as const),
  };

  const rows = await listContactExportRows(options);
  const csv = serializeContactCsv(rows);

  await db.insert(adminAuditLog).values({
    actorUserId: user.id,
    action: "contact.messages.export",
    entityType: "contact_message",
    entityId: null,
    before: null,
    after: {
      status,
      tag: options.tag ?? null,
      assignedTo: options.assignedTo ?? null,
      sorted: options.sort,
      hasDateRange: Boolean(options.from || options.to),
      rowCount: rows.length,
    },
  });

  const filename = `contact-messages-${new Date().toISOString().slice(0, 10)}.csv`;
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}
