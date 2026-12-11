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
      'linen-shirt,"Linen, shirt",SHIRT-M,Medium,49.00,USD,"A ""soft"" shirt"',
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
        variants: [
          { sku: "B-1", name: "One", priceInCents: 1200 },
          { sku: "B-2", name: "Two", priceInCents: 1300 },
        ],
      },
    ]);
    const parsedJson = parseImportFile({ text: json, filename: "catalog.json" });
    expect(parsedJson.products[0]?.slug).toBe("b");
    expect(parsedJson.products[0]?.variants[0]?.priceInCents).toBe(1200);
    expect(parsedJson.records).toBe(1);

    const ndjson = [
      JSON.stringify({ slug: "c", title: "C", variants: [{ sku: "C-1", name: "One", price: 12 }] }),
      JSON.stringify({ slug: "d", title: "D", variants: [{ sku: "D-1", name: "One", price: 13 }] }),
    ].join("\n");
    const parsedNdjson = parseImportFile({ text: ndjson, filename: "catalog.ndjson" });
    expect(parsedNdjson.products.map((product) => product.slug)).toEqual(["c", "d"]);
    expect(parsedNdjson.products[0]?.variants[0]?.priceInCents).toBe(1200);
    expect(parsedNdjson.records).toBe(2);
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

  it("rejects invalid price text and unclosed quotes", () => {
    const invalidPrice = parseImportFile({
      text: "slug,title,sku,variantName,price\nx,X,x-1,One,abc",
      filename: "catalog.csv",
    });
    expect(invalidPrice.issues.some((issue) => issue.field === "price")).toBe(true);

    const unclosed = parseImportFile({
      text: 'slug,title,sku,variantName,price\n"x,X,x-1,One,10',
      filename: "catalog.csv",
    });
    expect(unclosed.issues.some((issue) => /Unclosed/.test(issue.message))).toBe(true);
  });

  it("rejects a supplied nonnumeric JSON initialStock instead of defaulting to zero", () => {
    const text = JSON.stringify([
      {
        slug: "json-stock",
        title: "JSON stock",
        variants: [{ sku: "JSON-STOCK-1", name: "One", priceInCents: 100, initialStock: "lots" }],
      },
    ]);
    const parsed = parseImportFile({ text, filename: "catalog.json" });
    expect(parsed.issues.some((issue) => issue.field === "initialStock")).toBe(true);
    expect(parsed.products).toHaveLength(0);
  });

  it("rejects invalid stock and conflicting repeated product fields", () => {
    const invalidStock = parseImportFile({
      text: "slug,title,sku,variantName,price,stock\nx,X,x-1,One,10,abc",
      filename: "catalog.csv",
    });
    expect(invalidStock.issues.some((issue) => issue.field === "stock")).toBe(true);

    const conflict = parseImportFile({
      text: "slug,title,sku,variantName,price\nx,X,x-1,One,10\nx,Y,x-2,Two,10",
      filename: "catalog.csv",
    });
    expect(conflict.issues.some((issue) => issue.field === "title")).toBe(true);
  });

  it("rejects CSV row and column budgets during tokenization", () => {
    const rows = [
      "slug,title,sku,variantName,price",
      ...Array.from({ length: 10_001 }, (_, index) => `s${index},T,s${index}-1,One,10`),
    ];
    const tooManyRows = parseImportFile({ text: rows.join("\n"), filename: "catalog.csv" });
    expect(tooManyRows.issues.some((issue) => /too many rows/.test(issue.message))).toBe(true);

    const wideHeader = Array.from({ length: 201 }, (_, index) => `c${index}`).join(",");
    const wideRow = Array.from({ length: 201 }, () => "x").join(",");
    const tooManyColumns = parseImportFile({
      text: `${wideHeader}\n${wideRow}`,
      filename: "catalog.csv",
    });
    expect(tooManyColumns.issues.some((issue) => /too many columns/.test(issue.message))).toBe(
      true,
    );
  });

  it("bounds JSON product/NDJSON line counts and diagnostics", () => {
    const products = Array.from({ length: 5_001 }, (_, index) => ({
      slug: `json-${index}`,
      title: "T",
      variants: [{ sku: `JSON-${index}`, name: "One", priceInCents: 100 }],
    }));
    const tooManyProducts = parseImportFile({
      text: JSON.stringify(products),
      filename: "catalog.json",
    });
    expect(tooManyProducts.issues.some((issue) => /products; the limit/.test(issue.message))).toBe(
      true,
    );

    const lines = Array.from({ length: 10_002 }, (_, index) =>
      JSON.stringify({
        slug: `nd-${index}`,
        title: "T",
        variants: [{ sku: `ND-${index}`, name: "One", priceInCents: 100 }],
      }),
    ).join("\n");
    const tooManyLines = parseImportFile({ text: lines, filename: "catalog.ndjson" });
    expect(tooManyLines.issues.some((issue) => /too many lines/.test(issue.message))).toBe(true);

    const invalid = parseImportFile({
      text: JSON.stringify(Array.from({ length: 201 }, () => ({}))),
      filename: "catalog.json",
    });
    expect(invalid.issues.some((issue) => /Too many validation errors/.test(issue.message))).toBe(
      true,
    );
  });

  it("handles quoted newlines without splitting the record", () => {
    const rows = parseDelimited('a,b\n"one\ntwo",three\n', ",");
    expect(rows).toEqual([
      ["a", "b"],
      ["one\ntwo", "three"],
    ]);
  });
});
