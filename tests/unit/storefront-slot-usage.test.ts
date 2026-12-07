import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { STOREFRONT_SLOT_NAMES } from "@/themes/types";

const SOURCE_ROOT = join(process.cwd(), "src");

function collectSource(path: string): string[] {
  return readdirSync(path, { withFileTypes: true }).flatMap((entry) => {
    const fullPath = join(path, entry.name);
    if (entry.isDirectory()) return collectSource(fullPath);
    return /\.[jt]sx?$/.test(entry.name) ? [fullPath] : [];
  });
}

const sourceFiles = collectSource(SOURCE_ROOT);
const sourceText = sourceFiles.map((path) => readFileSync(path, "utf8")).join("\n");

describe("Storefront slot coverage", () => {
  it.each(STOREFRONT_SLOT_NAMES)("renders or explicitly reserves %s", (slotName) => {
    const rendered = new RegExp(`<StoreSlot\\b[^>]*\\bname=[\"']${slotName}[\"']`).test(sourceText);
    const reserved = new RegExp(`@slot-reserved\\s+${slotName}\\b`).test(sourceText);
    expect(rendered || reserved, `${slotName} needs a StoreSlot usage or an @slot-reserved annotation`).toBe(true);
  });
});
