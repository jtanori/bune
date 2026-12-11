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

  it("preserves field presence and parses stockMode/isActive", () => {
    const csv = [
      "slug,title,sku,variantName,price,currency,stock,stockMode,isActive,description,images,optionDefinitions",
      "presence-product,Presence,P-1,One,10,EUR,10,set,false,,,",
    ].join("\n");
    const parsed = parseImportFile({ text: csv, filename: "catalog.csv" });
    expect(parsed.issues).toEqual([]);
    const product = parsed.products[0]!;
    const variant = product.variants[0]!;

    expect(product.presence).toMatchObject({
      description: true,
      categorySlug: false,
      productType: false,
      attributes: false,
      metadata: false,
      images: true,
      options: true,
    });
    expect(product.description).toBeNull();
    expect(product.images).toEqual([]);
    expect(product.options).toEqual([]);
    expect(variant.currency).toBe("EUR");
    expect(variant.stockProvided).toBe(true);
    expect(variant.stockMode).toBe("set");
    expect(variant.isActive).toBe(false);
    expect(variant.presence).toMatchObject({
      currency: true,
      stock: true,
      stockMode: true,
      isActive: true,
      compareAtPriceInCents: false,
      weightGrams: false,
      dimensionsJson: false,
    });

    const minimal = parseImportFile({
      text: "slug,title,sku,variantName,price\nminimal,Minimal,M-1,One,10",
      filename: "catalog.csv",
    });
    expect(minimal.products[0]!.variants[0]!.presence.currency).toBe(false);
    expect(minimal.products[0]!.variants[0]!.currency).toBe("USD");
    expect(minimal.products[0]!.variants[0]!.stockProvided).toBe(false);
    expect(minimal.products[0]!.variants[0]!.stockMode).toBeUndefined();
    expect(minimal.products[0]!.variants[0]!.isActive).toBeUndefined();
  });

  it("keeps blank CSV stock as no change and rejects JSON null stock", () => {
    const blankCsv = parseImportFile({
      text: "slug,title,sku,variantName,price,stock\nblank,Blank,B-1,One,10,",
      filename: "catalog.csv",
    });
    expect(blankCsv.issues).toEqual([]);
    expect(blankCsv.products[0]!.variants[0]!.stockProvided).toBe(false);

    const nullJson = parseImportFile({
      text: JSON.stringify([
        {
          slug: "null-stock",
          title: "Null stock",
          variants: [{ sku: "NULL-1", name: "One", priceInCents: 100, stock: null }],
        },
      ]),
      filename: "catalog.json",
    });
    expect(nullJson.issues.some((issue) => issue.field === "stock")).toBe(true);
  });

  it("rejects isArchived and normalizes an empty JSON category", () => {
    const archived = parseImportFile({
      text: JSON.stringify([
        {
          slug: "archived",
          title: "Archived",
          isArchived: false,
          variants: [{ sku: "ARCH-1", name: "One", priceInCents: 100 }],
        },
      ]),
      filename: "catalog.json",
    });
    expect(archived.issues.some((issue) => issue.field === "isArchived")).toBe(true);

    const archivedCsv = parseImportFile({
      text: "slug,title,sku,variantName,price,isArchived\na,A,A-1,One,10,false",
      filename: "catalog.csv",
    });
    expect(archivedCsv.issues.some((issue) => issue.field === "isArchived")).toBe(true);

    const emptyCategory = parseImportFile({
      text: JSON.stringify([
        {
          slug: "empty-category",
          title: "Empty category",
          categorySlug: "",
          variants: [{ sku: "CAT-1", name: "One", priceInCents: 100 }],
        },
      ]),
      filename: "catalog.json",
    });
    expect(emptyCategory.issues).toEqual([]);
    expect(emptyCategory.products[0]!.categorySlug).toBeNull();
  });

  it("accepts a signed delta and rejects stock/mode mismatches", () => {
    const json = JSON.stringify([
      {
        slug: "delta-product",
        title: "Delta",
        description: null,
        images: [],
        variants: [
          {
            sku: "DELTA-1",
            name: "One",
            priceInCents: 100,
            stock: -5,
            stockMode: "delta",
            isActive: false,
          },
        ],
      },
    ]);
    const parsed = parseImportFile({ text: json, filename: "catalog.json" });
    expect(parsed.issues).toEqual([]);
    expect(parsed.products[0]!.description).toBeNull();
    expect(parsed.products[0]!.images).toEqual([]);
    expect(parsed.products[0]!.variants[0]!.initialStock).toBe(-5);
    expect(parsed.products[0]!.variants[0]!.stockMode).toBe("delta");
    expect(parsed.products[0]!.variants[0]!.isActive).toBe(false);

    const negativeSet = parseImportFile({
      text: JSON.stringify([
        {
          slug: "negative-set",
          title: "Negative",
          variants: [{ sku: "NEG-1", name: "One", priceInCents: 100, stock: -1 }],
        },
      ]),
      filename: "catalog.json",
    });
    expect(negativeSet.issues.some((issue) => issue.field === "stock")).toBe(true);

    const modeWithoutStock = parseImportFile({
      text: JSON.stringify([
        {
          slug: "mode-only",
          title: "Mode",
          variants: [{ sku: "MODE-1", name: "One", priceInCents: 100, stockMode: "delta" }],
        },
      ]),
      filename: "catalog.json",
    });
    expect(modeWithoutStock.issues.some((issue) => issue.field === "stockMode")).toBe(true);
  });

  it("handles quoted newlines without splitting the record", () => {
    const rows = parseDelimited('a,b\n"one\ntwo",three\n', ",");
    expect(rows).toEqual([
      ["a", "b"],
      ["one\ntwo", "three"],
    ]);
  });
});
