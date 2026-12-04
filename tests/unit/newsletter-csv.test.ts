import { describe, expect, it } from "vitest";
import {
  serializeSubscribersCsv,
  NEWSLETTER_CSV_HEADER,
  type NewsletterCsvRow,
} from "@/modules/marketing/newsletter-csv";

/**
 * ISS-117 DASH-P3-AC-03: the newsletter CSV export serializer is a pure
 * function (no DB/Next imports) — pin RFC 4180 behavior here.
 */
describe("Unit: newsletter CSV serializer (ISS-117)", () => {
  const row = (overrides: Partial<NewsletterCsvRow> = {}): NewsletterCsvRow => ({
    email: "subscriber@example.com",
    source: "footer",
    createdAt: new Date("2026-12-04T12:00:00.000Z"),
    ...overrides,
  });

  it("emits the fixed header row first", () => {
    const csv = serializeSubscribersCsv([]);
    expect(csv.startsWith(NEWSLETTER_CSV_HEADER.join(",") + "\r\n")).toBe(true);
  });

  it("serializes plain rows with CRLF line endings and ISO timestamps", () => {
    const csv = serializeSubscribersCsv([row()]);
    const lines = csv.trimEnd().split("\r\n");
    expect(lines).toHaveLength(2);
    expect(lines[1]).toBe("subscriber@example.com,footer,2026-12-04T12:00:00.000Z");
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
    const rows = Array.from({ length: 500 }, (_, i) =>
      row({ email: `user${i}@example.com` }),
    );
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
