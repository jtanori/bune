/**
 * Pure CSV serializer for the newsletter subscriber export
 * (ISS-117 DASH-P3-AC-03; lifecycle columns added by ISS-127 AC-07).
 *
 * No DB/Next/network imports — unit-testable in isolation. RFC 4180 rules: CRLF
 * line endings, fields containing commas, double quotes, or newlines are quoted
 * with internal quotes doubled.
 *
 * The export is the audit artifact for consent, so it carries the lifecycle, not
 * just the address: status, the legal version accepted, and both transition
 * timestamps. A missing timestamp is an empty field rather than a fabricated
 * date — an audit that guesses is worse than one with a gap.
 *
 * PII note: subscriber emails are the export payload by design (admin-only
 * capability guard on the route). Never log the rows — see SECURITY.md.
 */

export interface NewsletterCsvRow {
  email: string;
  source: string;
  /** `subscribed` | `unsubscribed`; free-form so a bad row is visible. */
  status: string;
  /** Legal privacy version accepted, or `legacy` for pre-consent rows. */
  consentVersion: string | null;
  /** First/current subscription time. Falls back to `createdAt` for legacy rows. */
  subscribedAt: Date | null;
  unsubscribedAt: Date | null;
  createdAt: Date;
}

export const NEWSLETTER_CSV_HEADER = [
  "email",
  "source",
  "status",
  "consent_version",
  "subscribed_at",
  "unsubscribed_at",
  "created_at",
] as const;

function escapeCsvField(value: string): string {
  if (/[",\n\r]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

function optionalIso(value: Date | null | undefined): string {
  return value ? value.toISOString() : "";
}

export function serializeSubscribersCsv(rows: NewsletterCsvRow[]): string {
  const lines: string[] = [NEWSLETTER_CSV_HEADER.join(",")];
  for (const row of rows) {
    lines.push(
      [
        escapeCsvField(row.email),
        escapeCsvField(row.source),
        escapeCsvField(row.status),
        escapeCsvField(row.consentVersion ?? ""),
        escapeCsvField(optionalIso(row.subscribedAt ?? row.createdAt)),
        escapeCsvField(optionalIso(row.unsubscribedAt)),
        escapeCsvField(row.createdAt.toISOString()),
      ].join(","),
    );
  }
  return lines.join("\r\n") + "\r\n";
}
