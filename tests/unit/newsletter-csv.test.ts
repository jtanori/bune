import { describe, expect, it } from "vitest";
import {
  serializeSubscribersCsv,
  NEWSLETTER_CSV_HEADER,
  type NewsletterCsvRow,
} from "@/modules/marketing/newsletter-csv";

/**
 * ISS-117 DASH-P3-AC-03 built the export; ISS-127 AC-07 extended it to the
 * consent audit artifact. The serializer is a pure function (no DB/Next
 * imports), so the shape of the audit record is pinned here.
 */
describe("Unit: newsletter CSV serializer (ISS-117, ISS-127)", () => {
  const createdAt = new Date("2026-12-04T12:00:00.000Z");
  const subscribedAt = new Date("2026-12-05T08:30:00.000Z");
  const unsubscribedAt = new Date("2026-12-06T09:45:00.000Z");

  const row = (overrides: Partial<NewsletterCsvRow> = {}): NewsletterCsvRow => ({
    email: "subscriber@example.com",
    source: "footer",
    status: "subscribed",
    consentVersion: "base/privacy/en@3",
    subscribedAt,
    unsubscribedAt: null,
    createdAt,
    ...overrides,
  });

  it("emits the seven-column audit header first", () => {
    // Pinned literally as well as against the constant: the header is a
    // contract with whatever consumes the file, so a silent reorder must fail.
    expect(NEWSLETTER_CSV_HEADER.join(",")).toBe(
      "email,source,status,consent_version,subscribed_at,unsubscribed_at,created_at",
    );
    expect(serializeSubscribersCsv([]).startsWith(NEWSLETTER_CSV_HEADER.join(",") + "\r\n")).toBe(
      true,
    );
  });

  it("serializes a subscribed row with CRLF line endings and ISO timestamps", () => {
    const csv = serializeSubscribersCsv([row()]);
    const lines = csv.trimEnd().split("\r\n");
    expect(lines).toHaveLength(2);
    // Three columns come straight from the row, then the two lifecycle
    // timestamps and the creation stamp; a missing unsubscribe is an empty
    // field, never a fabricated date.
    expect(lines[1]).toBe(
      "subscriber@example.com,footer,subscribed,base/privacy/en@3," +
        "2026-12-05T08:30:00.000Z,,2026-12-04T12:00:00.000Z",
    );
  });

  it("records the lifecycle of an unsubscribed row", () => {
    const csv = serializeSubscribersCsv([
      row({ status: "unsubscribed", unsubscribedAt, consentVersion: "base/privacy/es-MX@2" }),
    ]);
    const dataLine = csv.trimEnd().split("\r\n")[1]!;
    expect(dataLine).toContain(",unsubscribed,base/privacy/es-MX@2,");
    expect(dataLine).toContain("2026-12-06T09:45:00.000Z");
  });

  it("falls back to created_at when a legacy row has no subscribed_at", () => {
    const csv = serializeSubscribersCsv([row({ subscribedAt: null, consentVersion: "legacy" })]);
    const columns = csv.trimEnd().split("\r\n")[1]!.split(",");
    // email, source, status, consent_version, subscribed_at, unsubscribed_at, created_at
    expect(columns[3]).toBe("legacy");
    expect(columns[4]).toBe("2026-12-04T12:00:00.000Z");
  });

  it("writes an empty consent_version rather than inventing one", () => {
    const csv = serializeSubscribersCsv([row({ consentVersion: null })]);
    const columns = csv.trimEnd().split("\r\n")[1]!.split(",");
    expect(columns[3]).toBe("");
  });

  it("quotes fields containing commas and doubles internal quotes", () => {
    const csv = serializeSubscribersCsv([
      row({ email: "weird,name@example.com", source: 'the "best" source' }),
    ]);
    const dataLine = csv.trimEnd().split("\r\n")[1]!;
    expect(dataLine).toContain('"weird,name@example.com"');
    expect(dataLine).toContain('"the ""best"" source"');
  });

  it("quotes fields containing newlines", () => {
    const csv = serializeSubscribersCsv([row({ source: "line1\nline2" })]);
    expect(csv).toContain('"line1\nline2"');
  });

  it("preserves row order and handles many rows", () => {
    const rows = Array.from({ length: 500 }, (_, i) => row({ email: `user${i}@example.com` }));
    const csv = serializeSubscribersCsv(rows);
    const lines = csv.trimEnd().split("\r\n");
    expect(lines).toHaveLength(501);
    expect(lines[1]).toContain("user0@example.com");
    expect(lines[500]).toContain("user499@example.com");
  });

  it("always terminates with CRLF", () => {
    expect(serializeSubscribersCsv([row()]).endsWith("\r\n")).toBe(true);
  });
});
