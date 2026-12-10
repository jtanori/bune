import { describe, expect, it } from "vitest";
import {
  detectFormat,
  parseDelimited,
  parseImportFile,
} from "../../src/modules/catalog/import/parser";

describe("catalog import parser (ISS-213)", () => {
  it("detects the supported formats by extension and content type", () => {
    expect(detectFormat("catalog.csv", "")).toBe("csv");
    expect(detectFormat("catalog.tsv", "")).toBe("tsv");
    expect(detectFormat("catalog.json", "")).toBe("json");
    expect(detectFormat("catalog.ndjson", "")).toBe("ndjson");
    expect(detectFormat("catalog.txt", "text/csv")).toBe("csv");
    expect(detectFormat("catalog.txt", "")).toBeNull();
  });

  it("parses quoted CSV fields, escaped quotes, BOM, and CRLF", () => {
    const csv = [
      "\uFEFFslug,title,sku,variantName,price,currency,description",
      'linen-shirt,"Linen, shirt",SHIRT-S,Small,49.00,USD,"A ""soft"" shirt"',
      'linen-shirt,"Linen, shirt",SHIRT-M,Medium,49.00,USD,A soft shirt',
    ].join("\r\n");

    const parsed = parseImportFile({ text: csv, filename: "catalog.csv" });
    expect(parsed.issues).toEqual([]);
    expect(parsed.products).toHaveLength(1);
    expect(parsed.products[0]).toMatchObject({
      slug: "linen-shirt",
      title: "Linen, shirt",
      description: 'A "soft" shirt',
    });
    expect(parsed.products[0]!.variants.map((variant) => variant.sku)).toEqual([
      "SHIRT-S",
      "SHIRT-M",
    ]);
    expect(parsed.products[0]!.variants[0]!.priceInCents).toBe(4900);
  });

  it("parses TSV and JSON/NDJSON products", () => {
    const tsv = "slug\ttitle\tsku\tvariantName\tprice\na\tA\tA-1\tOne\t10";
    const parsedTsv = parseImportFile({ text: tsv, filename: "catalog.tsv" });
    expect(parsedTsv.products[0]?.variants[0]?.priceInCents).toBe(1000);

    const json = JSON.stringify([
      {
        slug: "b",
        title: "B",
        variants: [{ sku: "B-1", name: "One", priceInCents: 1200 }],
      },
    ]);
    const parsedJson = parseImportFile({ text: json, filename: "catalog.json" });
    expect(parsedJson.products[0]?.slug).toBe("b");
    expect(parsedJson.products[0]?.variants[0]?.priceInCents).toBe(1200);

    const ndjson = [
      JSON.stringify({ slug: "c", title: "C", variants: [{ sku: "C-1", name: "One", price: 12 }] }),
      JSON.stringify({ slug: "d", title: "D", variants: [{ sku: "D-1", name: "One", price: 13 }] }),
    ].join("\n");
    const parsedNdjson = parseImportFile({ text: ndjson, filename: "catalog.ndjson" });
    expect(parsedNdjson.products.map((product) => product.slug)).toEqual(["c", "d"]);
    expect(parsedNdjson.products[0]?.variants[0]?.priceInCents).toBe(1200);
  });

  it("reports invalid JSON columns and unsupported formats", () => {
    const csv = ["slug,title,sku,variantName,price,attributes", "e,E,E-1,One,10,{not-json"].join(
      "\n",
    );
    const parsed = parseImportFile({ text: csv, filename: "catalog.csv" });
    expect(parsed.issues.some((issue) => issue.field === "attributes")).toBe(true);

    const unsupported = parseImportFile({ text: "x", filename: "catalog.xlsx" });
    expect(unsupported.format).toBeNull();
    expect(unsupported.issues[0]?.message).toMatch(/Unsupported format/);
  });

  it("handles quoted newlines without splitting the record", () => {
    const rows = parseDelimited('a,b\n"one\ntwo",three\n', ",");
    expect(rows).toEqual([
      ["a", "b"],
      ["one\ntwo", "three"],
    ]);
  });
});
