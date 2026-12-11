import type {
  ImportFormat,
  ImportIssue,
  ParsedCatalog,
  RawProduct,
  RawVariant,
} from "./types";

/**
 * Dependency-free catalog parser (ISS-213).
 *
 * CSV/TSV use one row per variant with the product columns repeated and JSON
 * columns for nested fields. JSON is an array of product objects; NDJSON is one
 * product object per line. The parser only shapes data; `validation.ts` resolves
 * categories, checks duplicates, and hands the result to `CreateProductSchema`.
 */

export function detectFormat(filename: string, contentType: string): ImportFormat | null {
  const name = filename.toLowerCase();
  if (name.endsWith(".csv")) return "csv";
  if (name.endsWith(".tsv")) return "tsv";
  if (name.endsWith(".json")) return "json";
  if (name.endsWith(".ndjson") || name.endsWith(".jsonl")) return "ndjson";
  if (contentType.includes("tab-separated")) return "tsv";
  if (contentType.includes("csv")) return "csv";
  if (contentType.includes("ndjson")) return "ndjson";
  if (contentType.includes("json")) return "json";
  return null;
}

function stripBom(text: string): string {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

const MAX_DELIMITED_COLUMNS = 200;
// Scan/memory budget; the public 5,000-record cap is applied after blank rows
// are discarded, so a file may contain blank separators without being refused.
const MAX_DELIMITED_ROWS = 10_000;
const MAX_JSON_PRODUCTS = 5_000;
const MAX_JSON_VARIANTS = 5_000;
const MAX_NDJSON_LINES = 10_000;
const MAX_DIAGNOSTICS = 200;

/** RFC 4180-style delimited parser; handles quotes, escaped quotes, and CRLF. */
export function parseDelimited(
  text: string,
  delimiter: string,
  limits: { maxRows?: number; maxColumns?: number } = {},
): string[][] {
  const input = stripBom(text);
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;

  for (let index = 0; index < input.length; index += 1) {
    const char = input[index]!;
    if (quoted) {
      if (char === '"' && input[index + 1] === '"') {
        field += '"';
        index += 1;
      } else if (char === '"') {
        quoted = false;
      } else {
        field += char;
      }
      continue;
    }

    if (char === '"') {
      quoted = true;
    } else if (char === delimiter) {
      row.push(field);
      field = "";
      if (limits.maxColumns && row.length > limits.maxColumns) {
        throw new Error("A row has too many columns");
      }
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && input[index + 1] === "\n") index += 1;
      row.push(field);
      field = "";
      if (limits.maxColumns && row.length > limits.maxColumns) {
        throw new Error("A row has too many columns");
      }
      rows.push(row);
      if (limits.maxRows && rows.length > limits.maxRows) {
        throw new Error("The file has too many rows");
      }
      row = [];
    } else {
      field += char;
    }
  }

  if (quoted) {
    throw new Error("Unclosed quoted field");
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    if (limits.maxColumns && row.length > limits.maxColumns) {
      throw new Error("A row has too many columns");
    }
    rows.push(row);
    if (limits.maxRows && rows.length > limits.maxRows) {
      throw new Error("The file has too many rows");
    }
  }
  return rows;
}

function normalizeHeader(value: string): string {
  return value.trim().toLowerCase().replace(/[\s_-]+/g, "");
}

const normalizedHeaderCache = new WeakMap<readonly string[], string[]>();

function headerIndex(headers: string[], aliases: readonly string[]): number {
  let normalized = normalizedHeaderCache.get(headers);
  if (!normalized) {
    normalized = headers.map(normalizeHeader);
    normalizedHeaderCache.set(headers, normalized);
  }
  for (const alias of aliases) {
    const index = normalized.indexOf(normalizeHeader(alias));
    if (index >= 0) return index;
  }
  return -1;
}

function valueAt(row: string[], index: number): string {
  return index >= 0 ? (row[index] ?? "").trim() : "";
}

function parseJson<T>(
  value: string,
  fallback: T,
  issues: ImportIssue[],
  row: number,
  field: string,
): T {
  if (!value) return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    issues.push({ row, field, message: `${field} must be valid JSON` });
    return fallback;
  }
}

function parseInteger(value: string): number | null {
  if (!value) return null;
  const parsed = Number(value.replace(/,/g, ""));
  return Number.isInteger(parsed) ? parsed : null;
}

class ImportDepthError extends Error {}

function stableStringify(value: unknown, depth = 0): string {
  if (depth > 20) throw new ImportDepthError("product fields are nested too deeply");
  if (Array.isArray(value)) return `[${value.map((item) => stableStringify(item, depth + 1)).join(",")}]`;
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableStringify(record[key], depth + 1)}`)
      .join(",")}}`;
  }
  return JSON.stringify(value) ?? "undefined";
}

function optionalInteger(
  value: unknown,
  field: string,
  row: number,
  issues: ImportIssue[],
  allowNull = false,
): number | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) {
    if (allowNull) return null;
    issues.push({ row, field, message: `${field} must be a non-negative integer` });
    return undefined;
  }
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0) {
    issues.push({ row, field, message: `${field} must be a non-negative integer` });
    return undefined;
  }
  return value;
}

function parsePriceCents(row: string[], header: string[], issues: ImportIssue[], rowNumber: number) {
  const centsIndex = headerIndex(header, ["priceInCents", "priceincents"]);
  const priceIndex = headerIndex(header, ["price"]);
  const cents = valueAt(row, centsIndex);
  if (cents) {
    const normalized = cents.replace(/,/g, "");
    if (!/^\d+$/.test(normalized)) {
      issues.push({
        row: rowNumber,
        field: "priceInCents",
        message: "priceInCents must be a non-negative integer",
      });
      return undefined;
    }
    return Number(normalized);
  }
  const price = valueAt(row, priceIndex);
  if (!price) {
    issues.push({
      row: rowNumber,
      field: "price",
      message: "price or priceInCents is required",
    });
    return undefined;
  }
  const normalized = price.replace(/[$,\s]/g, "");
  if (!/^\d+(?:\.\d{1,2})?$/.test(normalized)) {
    issues.push({ row: rowNumber, field: "price", message: "price must be a non-negative number" });
    return undefined;
  }
  return Math.round(Number(normalized) * 100);
}

function required(
  row: string[],
  header: string[],
  aliases: readonly string[],
  field: string,
  rowNumber: number,
  issues: ImportIssue[],
): string {
  const value = valueAt(row, headerIndex(header, aliases));
  if (!value) issues.push({ row: rowNumber, field, message: `${field} is required` });
  return value;
}

function parseDelimitedCatalog(text: string, delimiter: string, format: ImportFormat): ParsedCatalog {
  const issues: ImportIssue[] = [];
  let rows: string[][];
  try {
    rows = parseDelimited(text, delimiter, {
      maxRows: MAX_DELIMITED_ROWS + 1,
      maxColumns: MAX_DELIMITED_COLUMNS,
    });
  } catch (error) {
    return {
      format,
      products: [],
      issues: [
        {
          row: null,
          message:
            error instanceof Error ? error.message : "The delimited file could not be parsed",
        },
      ],
      records: 0,
    };
  }
  if (rows.length === 0) {
    return { format, products: [], issues: [{ row: null, message: "The file is empty" }], records: 0 };
  }

  const header = rows[0]!.map((value) => value.trim());
  const requiredHeaders = {
    slug: headerIndex(header, ["slug"]),
    title: headerIndex(header, ["title"]),
    sku: headerIndex(header, ["sku"]),
    variantName: headerIndex(header, ["variantName", "variant", "name"]),
  };
  for (const [field, index] of Object.entries(requiredHeaders)) {
    if (index < 0) {
      issues.push({ row: 1, field, message: `Missing required column: ${field}` });
    }
  }
  if (issues.length > 0) return { format, products: [], issues, records: 0 };

  const bySlug = new Map<string, RawProduct>();
  const comparisonBySlug = new Map<string, Record<string, string>>();
  let records = 0;

  for (let index = 1; index < rows.length; index += 1) {
    const row = rows[index]!;
    if (row.every((value) => value.trim() === "")) continue;
    const rowNumber = index + 1;
    records += 1;

    const slug = required(row, header, ["slug"], "slug", rowNumber, issues);
    const title = required(row, header, ["title"], "title", rowNumber, issues);
    const sku = required(row, header, ["sku"], "sku", rowNumber, issues);
    const variantName = required(row, header, ["variantName", "variant", "name"], "variantName", rowNumber, issues);
    const priceInCents = parsePriceCents(row, header, issues, rowNumber);
    if (!slug || !title || !sku || !variantName || priceInCents === undefined) continue;

    const rowIssuesBefore = issues.length;
    const stockText = valueAt(row, headerIndex(header, ["stock", "initialStock", "quantity"]));
    let initialStock = 0;
    if (stockText) {
      const parsedStock = parseInteger(stockText);
      if (parsedStock === null || parsedStock < 0) {
        issues.push({
          row: rowNumber,
          field: "stock",
          message: "stock must be a non-negative integer",
        });
      } else {
        initialStock = parsedStock;
      }
    }

    const variant: RawVariant = {
      row: rowNumber,
      sku,
      name: variantName,
      priceInCents,
      currency: valueAt(row, headerIndex(header, ["currency"])) || "USD",
      options: parseJson<Record<string, string>>(
        valueAt(row, headerIndex(header, ["variantOptions", "variantoptions", "options"])),
        {},
        issues,
        rowNumber,
        "variantOptions",
      ),
      initialStock,
    };

    const compareAt = valueAt(row, headerIndex(header, ["compareAtPriceInCents", "compareatpriceincents"]));
    if (compareAt) {
      const parsed = parseInteger(compareAt);
      if (parsed === null || parsed < 0) {
        issues.push({
          row: rowNumber,
          field: "compareAtPriceInCents",
          message: "compareAtPriceInCents must be a non-negative integer",
        });
      } else {
        variant.compareAtPriceInCents = parsed;
      }
    }
    const weight = valueAt(row, headerIndex(header, ["weightGrams", "weightgrams"]));
    if (weight) {
      const parsed = parseInteger(weight);
      if (parsed === null || parsed < 0) {
        issues.push({
          row: rowNumber,
          field: "weightGrams",
          message: "weightGrams must be a non-negative integer",
        });
      } else {
        variant.weightGrams = parsed;
      }
    }
    const dimensions = valueAt(row, headerIndex(header, ["dimensions", "dimensionsJson", "dimensionsjson"]));
    if (dimensions) {
      variant.dimensionsJson = parseJson<Record<string, number> | null>(
        dimensions,
        null,
        issues,
        rowNumber,
        "dimensions",
      );
    }

    const description = valueAt(row, headerIndex(header, ["description"])) || undefined;
    const categorySlug =
      valueAt(row, headerIndex(header, ["categorySlug", "categoryslug", "category"])) || undefined;
    const productType =
      valueAt(row, headerIndex(header, ["productType", "producttype", "type"])) || undefined;
    const attributes = parseJson<Record<string, string>>(
      valueAt(row, headerIndex(header, ["attributes"])),
      {},
      issues,
      rowNumber,
      "attributes",
    );
    const metadata = parseJson<Record<string, unknown>>(
      valueAt(row, headerIndex(header, ["metadata"])),
      {},
      issues,
      rowNumber,
      "metadata",
    );
    const images = parseJson<unknown[]>(
      valueAt(row, headerIndex(header, ["images"])),
      [],
      issues,
      rowNumber,
      "images",
    );
    const options = parseJson<unknown[]>(
      valueAt(row, headerIndex(header, ["optionDefinitions", "optiondefinitions"])),
      [],
      issues,
      rowNumber,
      "optionDefinitions",
    );

    if (issues.length > rowIssuesBefore) continue;

    const existing = bySlug.get(slug);
    if (existing) {
      const existingComparison = comparisonBySlug.get(slug);
      if (!existingComparison) throw new Error("missing import comparison state");

      let rowComparison: Record<string, string>;
      try {
        rowComparison = {
          title,
          description: description ?? "",
          categorySlug: categorySlug ?? "",
          productType: productType ?? "",
          attributes: stableStringify(attributes),
          metadata: stableStringify(metadata),
          images: stableStringify(images),
          options: stableStringify(options),
        };
      } catch (error) {
        if (error instanceof ImportDepthError) {
          issues.push({
            row: rowNumber,
            field: "attributes",
            message: "Nested product fields exceed the supported comparison depth",
          });
          continue;
        }
        throw error;
      }

      let conflict = false;
      for (const [field, left] of Object.entries(existingComparison)) {
        if (String(left) !== String(rowComparison[field])) {
          issues.push({
            row: rowNumber,
            field,
            message: `${field} conflicts with the product on row ${existing.row}`,
          });
          conflict = true;
        }
      }
      if (!conflict) existing.variants.push(variant);
      continue;
    }

    let comparison: Record<string, string>;
    try {
      comparison = {
        title,
        description: description ?? "",
        categorySlug: categorySlug ?? "",
        productType: productType ?? "",
        attributes: stableStringify(attributes),
        metadata: stableStringify(metadata),
        images: stableStringify(images),
        options: stableStringify(options),
      };
    } catch (error) {
      if (error instanceof ImportDepthError) {
        issues.push({
          row: rowNumber,
          field: "attributes",
          message: "Nested product fields exceed the supported comparison depth",
        });
        continue;
      }
      throw error;
    }

    const product: RawProduct = {
      row: rowNumber,
      slug,
      title,
      description,
      categorySlug,
      productType,
      attributes,
      metadata,
      images,
      options,
      variants: [variant],
    };
    comparisonBySlug.set(slug, comparison);
    bySlug.set(slug, product);
  }

  return { format, products: [...bySlug.values()], issues, records };
}

function parseJsonProduct(value: unknown, row: number, issues: ImportIssue[]): RawProduct | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    issues.push({ row, message: "Each product must be an object" });
    return null;
  }
  const data = value as Record<string, unknown>;
  const slug = typeof data.slug === "string" ? data.slug.trim() : "";
  const title = typeof data.title === "string" ? data.title.trim() : "";
  if (!slug) issues.push({ row, field: "slug", message: "slug is required" });
  if (!title) issues.push({ row, field: "title", message: "title is required" });
  if (!Array.isArray(data.variants) || data.variants.length === 0) {
    issues.push({ row, field: "variants", message: "variants must contain at least one variant" });
    return null;
  }

  if (data.variants.length > MAX_JSON_VARIANTS) {
    issues.push({
      row,
      field: "variants",
      message: `A product may have at most ${MAX_JSON_VARIANTS} variants`,
    });
    return null;
  }

  const variants: RawVariant[] = [];
  for (let index = 0; index < data.variants.length; index += 1) {
    if (issues.length >= MAX_DIAGNOSTICS) break;
    const variant = data.variants[index];
    const variantRow = row + index;
    if (!variant || typeof variant !== "object") {
      issues.push({ row: variantRow, message: "Each variant must be an object" });
      continue;
    }
    const item = variant as Record<string, unknown>;
    const sku = typeof item.sku === "string" ? item.sku.trim() : "";
    const name = typeof item.name === "string" ? item.name.trim() : "";
    const price =
      typeof item.priceInCents === "number"
        ? item.priceInCents
        : typeof item.price === "number"
          ? Math.round(item.price * 100)
          : undefined;
    if (!sku) issues.push({ row: variantRow, field: "sku", message: "sku is required" });
    if (!name) issues.push({ row: variantRow, field: "name", message: "name is required" });
    if (price === undefined || !Number.isInteger(price) || price < 0) {
      issues.push({ row: variantRow, field: "price", message: "priceInCents must be a non-negative integer" });
      continue;
    }
    const variantIssuesBefore = issues.length;
    const stockValue = "initialStock" in item ? item.initialStock : "stock" in item ? item.stock : undefined;
    const initialStock = optionalInteger(stockValue, "initialStock", variantRow, issues) ?? 0;
    const compareAtPriceInCents = optionalInteger(
      item.compareAtPriceInCents,
      "compareAtPriceInCents",
      variantRow,
      issues,
      true,
    );
    const weightGrams = optionalInteger(item.weightGrams, "weightGrams", variantRow, issues, true);

    let currency = "USD";
    if (item.currency !== undefined) {
      if (typeof item.currency !== "string") {
        issues.push({ row: variantRow, field: "currency", message: "currency must be a string" });
      } else {
        currency = item.currency;
      }
    }
    if (
      item.options !== undefined &&
      (!item.options || typeof item.options !== "object" || Array.isArray(item.options))
    ) {
      issues.push({
        row: variantRow,
        field: "options",
        message: "options must be a JSON object",
      });
    }
    if (
      item.dimensionsJson !== undefined &&
      item.dimensionsJson !== null &&
      (typeof item.dimensionsJson !== "object" || Array.isArray(item.dimensionsJson))
    ) {
      issues.push({
        row: variantRow,
        field: "dimensionsJson",
        message: "dimensionsJson must be a JSON object",
      });
    }
    if (issues.length > variantIssuesBefore) continue;

    variants.push({
      row: variantRow,
      sku,
      name,
      priceInCents: price,
      currency,
      options:
        item.options && typeof item.options === "object" && !Array.isArray(item.options)
          ? (item.options as Record<string, string>)
          : {},
      initialStock,
      compareAtPriceInCents: compareAtPriceInCents ?? null,
      weightGrams: weightGrams ?? null,
      dimensionsJson:
        item.dimensionsJson && typeof item.dimensionsJson === "object"
          ? (item.dimensionsJson as Record<string, number>)
          : null,
    });
  }

  if (!slug || !title || variants.length === 0) return null;
  return {
    row,
    slug,
    title,
    description: typeof data.description === "string" ? data.description : undefined,
    categorySlug: typeof data.categorySlug === "string" ? data.categorySlug : undefined,
    productType: typeof data.productType === "string" ? data.productType : undefined,
    attributes:
      data.attributes && typeof data.attributes === "object" && !Array.isArray(data.attributes)
        ? (data.attributes as Record<string, string>)
        : {},
    metadata:
      data.metadata && typeof data.metadata === "object" && !Array.isArray(data.metadata)
        ? (data.metadata as Record<string, unknown>)
        : {},
    images: Array.isArray(data.images) ? data.images : [],
    options: Array.isArray(data.options) ? data.options : [],
    variants,
  };
}

function parseJsonCatalog(text: string, format: ImportFormat): ParsedCatalog {
  const issues: ImportIssue[] = [];
  try {
    const parsed = JSON.parse(stripBom(text)) as unknown;
    const list = Array.isArray(parsed)
      ? parsed
      : parsed &&
          typeof parsed === "object" &&
          Array.isArray((parsed as { products?: unknown }).products)
        ? ((parsed as { products: unknown[] }).products)
        : [parsed];
    if (list.length > MAX_JSON_PRODUCTS) {
      return {
        format,
        products: [],
        issues: [
          {
            row: null,
            message: `The file has ${list.length} products; the limit is ${MAX_JSON_PRODUCTS}`,
          },
        ],
        records: list.length,
      };
    }

    const products: RawProduct[] = [];
    let totalVariants = 0;
    for (let index = 0; index < list.length; index += 1) {
      if (issues.length >= MAX_DIAGNOSTICS) break;
      const product = parseJsonProduct(list[index], index + 1, issues);
      if (!product) continue;
      totalVariants += product.variants.length;
      if (totalVariants > MAX_JSON_VARIANTS) {
        return {
          format,
          products: [],
          issues: [
            {
              row: null,
              message: `The file has more than ${MAX_JSON_VARIANTS} variants; the limit is ${MAX_JSON_VARIANTS}`,
            },
          ],
          records: list.length,
        };
      }
      products.push(product);
    }
    if (issues.length >= MAX_DIAGNOSTICS) {
      issues.push({
        row: null,
        message: `Too many validation errors; fix the first ${MAX_DIAGNOSTICS} and retry.`,
      });
    }
    return {
      format,
      products,
      issues,
      records: products.length,
    };
  } catch {
    return { format, products: [], issues: [{ row: null, message: "The file is not valid JSON" }], records: 0 };
  }
}

function parseNdjsonCatalog(text: string): ParsedCatalog {
  const input = stripBom(text);
  let lineCount = 0;
  for (let index = 0; index < input.length; index += 1) {
    if (input[index] === "\n") {
      lineCount += 1;
      if (lineCount > MAX_NDJSON_LINES) {
        return {
          format: "ndjson",
          products: [],
          issues: [
            {
              row: null,
              message: `The file has too many lines; the limit is ${MAX_NDJSON_LINES}`,
            },
          ],
          records: lineCount,
        };
      }
    }
  }

  const issues: ImportIssue[] = [];
  const products: RawProduct[] = [];
  const lines = input.split(/\r?\n/);
  let totalVariants = 0;
  for (let index = 0; index < lines.length; index += 1) {
    if (issues.length >= MAX_DIAGNOSTICS) break;
    const line = lines[index]!;
    if (!line.trim()) continue;
    try {
      const value = JSON.parse(line) as unknown;
      const product = parseJsonProduct(value, index + 1, issues);
      if (!product) continue;
      totalVariants += product.variants.length;
      if (totalVariants > MAX_JSON_VARIANTS) {
        return {
          format: "ndjson",
          products: [],
          issues: [
            {
              row: null,
              message: `The file has more than ${MAX_JSON_VARIANTS} variants; the limit is ${MAX_JSON_VARIANTS}`,
            },
          ],
          records: products.length,
        };
      }
      products.push(product);
    } catch {
      issues.push({ row: index + 1, message: "Line is not valid JSON" });
    }
  }
  if (issues.length >= MAX_DIAGNOSTICS) {
    issues.push({
      row: null,
      message: `Too many validation errors; fix the first ${MAX_DIAGNOSTICS} and retry.`,
    });
  }
  return {
    format: "ndjson",
    products,
    issues,
    records: products.length,
  };
}

export function parseImportFile(input: {
  text: string;
  filename: string;
  contentType?: string;
}): ParsedCatalog {
  const format = detectFormat(input.filename, input.contentType ?? "");
  if (!format) {
    return {
      format: null,
      products: [],
      issues: [{ row: null, message: "Unsupported format; use CSV, TSV, JSON, or NDJSON" }],
      records: 0,
    };
  }
  if (format === "csv") return parseDelimitedCatalog(input.text, ",", "csv");
  if (format === "tsv") return parseDelimitedCatalog(input.text, "\t", "tsv");
  if (format === "ndjson") return parseNdjsonCatalog(input.text);
  return parseJsonCatalog(input.text, "json");
}
