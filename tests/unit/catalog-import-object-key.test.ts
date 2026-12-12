import { describe, expect, it } from "vitest";
import {
  MAX_IMPORT_FILENAME_LENGTH,
  buildImportObjectKey,
  canonicalizeImportContentType,
  hashObjectKey,
  isImportKeyForActor,
  parseImportObjectKey,
  sanitizeImportFilename,
} from "@/modules/catalog/import/object-key";

const ACTOR_A = "550e8400-e29b-41d4-a716-446655440000";
const ACTOR_B = "550e8400-e29b-41d4-a716-446655440001";
const OBJECT_UUID = "660e8400-e29b-41d4-a716-446655440000";

describe("catalog import object-key helper (GH-213b)", () => {
  it("builds and parses valid keys for every supported extension", () => {
    const cases = [
      ["catalog.csv", "csv", "csv"],
      ["catalog.tsv", "tsv", "tsv"],
      ["catalog.json", "json", "json"],
      ["catalog.ndjson", "ndjson", "ndjson"],
      ["catalog.jsonl", "jsonl", "ndjson"],
    ] as const;

    for (const [filename, extension, format] of cases) {
      const key = buildImportObjectKey(ACTOR_A, filename, OBJECT_UUID);
      expect(key).toBe(`imports/${ACTOR_A}/${OBJECT_UUID}/${filename}`);
      expect(parseImportObjectKey(key)).toEqual({
        actorId: ACTOR_A,
        uuid: OBJECT_UUID,
        filename,
        extension,
        format,
      });
      expect(isImportKeyForActor(key, ACTOR_A)).toBe(true);
      expect(isImportKeyForActor(key, ACTOR_B)).toBe(false);
    }
  });

  it("rejects path traversal, separators, NUL bytes, leading dots, and unsupported extensions", () => {
    const invalidFilenames = [
      "",
      "   ",
      ".csv",
      "   .csv",
      ".hidden.csv",
      "../catalog.csv",
      "dir/catalog.csv",
      "dir\\catalog.csv",
      "%2e%2e/catalog.csv",
      "catalog..csv",
      "catalog\x00.csv",
      "catalog.txt",
      "catalog.xlsx",
      "catalog",
    ];
    for (const filename of invalidFilenames) {
      expect(sanitizeImportFilename(filename), filename).toBeNull();
    }

    const invalidKeys = [
      "",
      `imports/${ACTOR_A}/not-a-uuid/catalog.csv`,
      `imports/not-a-uuid/${OBJECT_UUID}/catalog.csv`,
      `imports/${ACTOR_A}/${OBJECT_UUID}/../catalog.csv`,
      `imports/${ACTOR_A}/${OBJECT_UUID}/sub/catalog.csv`,
      `imports/${ACTOR_A}/${OBJECT_UUID}/catalog.txt`,
      `imports/${ACTOR_A}/${OBJECT_UUID}/%2e%2e.csv`,
      `other/${ACTOR_A}/${OBJECT_UUID}/catalog.csv`,
      `imports/${ACTOR_A}/${OBJECT_UUID}/.csv`,
    ];
    for (const key of invalidKeys) {
      expect(parseImportObjectKey(key), key).toBeNull();
      expect(isImportKeyForActor(key, ACTOR_A), key).toBe(false);
    }
  });

  it("sanitizes spaces, unicode, and over-long filenames deterministically", () => {
    expect(sanitizeImportFilename("Spring Catalog (2026)!.CSV")).toEqual({
      filename: "Spring-Catalog-2026.csv",
      extension: "csv",
      format: "csv",
    });

    expect(sanitizeImportFilename("❤️.ndjson")).toEqual({
      filename: "catalog.ndjson",
      extension: "ndjson",
      format: "ndjson",
    });

    const longName = `${"a".repeat(150)}.jsonl`;
    const sanitized = sanitizeImportFilename(longName);
    expect(sanitized).not.toBeNull();
    expect(sanitized!.filename.length).toBeLessThanOrEqual(MAX_IMPORT_FILENAME_LENGTH);
    expect(sanitized!.filename.endsWith(".jsonl")).toBe(true);

    expect(sanitizeImportFilename(`${"a".repeat(255)}.csv`)).toBeNull();

    const startMs = performance.now();
    const repeatedRun = sanitizeImportFilename(`a${"_".repeat(240)}b.csv`);
    expect(performance.now() - startMs).toBeLessThan(20);
    expect(repeatedRun).toEqual({
      filename: "a.csv",
      extension: "csv",
      format: "csv",
    });
  });

  it("canonicalizes empty, octet-stream, and OS browser content types per extension", () => {
    expect(canonicalizeImportContentType("", "csv")).toBe("text/csv");
    expect(canonicalizeImportContentType(undefined, "tsv")).toBe("text/tab-separated-values");
    expect(canonicalizeImportContentType("application/octet-stream", "ndjson")).toBe(
      "application/x-ndjson",
    );
    expect(canonicalizeImportContentType("application/vnd.ms-excel", "csv")).toBe("text/csv");
    expect(canonicalizeImportContentType("text/plain; charset=utf-8", "csv")).toBe("text/csv");
    expect(canonicalizeImportContentType("application/jsonl", "jsonl")).toBe("application/jsonl");
    expect(canonicalizeImportContentType("application/json", "json")).toBe("application/json");

    expect(canonicalizeImportContentType("application/json", "csv")).toBeNull();
    expect(canonicalizeImportContentType("image/png", "csv")).toBeNull();
    expect(canonicalizeImportContentType("text/html", "json")).toBeNull();
  });

  it("hashes object keys deterministically without returning the raw key", () => {
    const key = buildImportObjectKey(ACTOR_A, "catalog.csv", OBJECT_UUID);
    const digest = hashObjectKey(key);
    expect(digest).toMatch(/^[0-9a-f]{64}$/);
    expect(digest).toBe(hashObjectKey(key));
    expect(digest).not.toContain("catalog.csv");
  });
});
