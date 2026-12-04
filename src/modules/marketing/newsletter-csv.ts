/**
 * Pure CSV serializer for the newsletter subscriber export
 * (ISS-117 DASH-P3-AC-03). No DB/Next/network imports — unit-testable in
 * isolation. RFC 4180 rules: CRLF line endings, fields containing commas,
 * double quotes, or newlines are quoted with internal quotes doubled.
 *
 * PII note: subscriber emails are the export payload by design (admin-only
 * capability guard on the route). Never log the rows — see SECURITY.md.
 */

export interface NewsletterCsvRow {
  email: string;
  source: string;
  createdAt: Date;
}

export const NEWSLETTER_CSV_HEADER = ["email", "source", "subscribed_at"] as const;

function escapeCsvField(value: string): string {
  if (/[",\n\r]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export function serializeSubscribersCsv(rows: NewsletterCsvRow[]): string {
  const lines: string[] = [NEWSLETTER_CSV_HEADER.join(",")];
  for (const row of rows) {
    lines.push(
      [
        escapeCsvField(row.email),
        escapeCsvField(row.source),
        escapeCsvField(row.createdAt.toISOString()),
      ].join(","),
    );
  }
  return lines.join("\r\n") + "\r\n";
}
