import { describe, it, expect } from "vitest";
import fs from "fs";
import path from "path";
import enMessages from "../../messages/en.json";
import esMxMessages from "../../messages/es-MX.json";
import { scanSourceForUnresolvedKeys } from "../helpers/i18n-scanner";

function flattenKeys(obj: Record<string, any>, prefix = ""): Record<string, string> {
  const result: Record<string, string> = {};
  for (const [key, value] of Object.entries(obj)) {
    const nextKey = prefix ? `${prefix}.${key}` : key;
    if (value && typeof value === "object" && !Array.isArray(value)) {
      Object.assign(result, flattenKeys(value, nextKey));
    } else {
      result[nextKey] = String(value);
    }
  }
  return result;
}

function extractPlaceholders(str: string): string[] {
  const matches = str.match(/\{([^}]+)\}/g) || [];
  return matches.sort();
}

function findReferencedNamespaces(dirs: string[]): string[] {
  const namespaces = new Set<string>();
  const regexes = [
    /useTranslations\(\s*["']([^"']+)["']\s*\)/g,
    /getTranslations\(\s*["']([^"']+)["']\s*\)/g,
    /namespace:\s*["']([^"']+)["']/g,
  ];

  function walk(dir: string) {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(fullPath);
      } else if (entry.isFile() && /\.(ts|tsx)$/.test(entry.name)) {
        const content = fs.readFileSync(fullPath, "utf8");
        for (const regex of regexes) {
          let match: RegExpExecArray | null;
          while ((match = regex.exec(content)) !== null) {
            if (match[1]) namespaces.add(match[1]);
          }
        }
      }
    }
  }

  for (const d of dirs) {
    walk(d);
  }
  return Array.from(namespaces).sort();
}

describe("i18n Translation Catalog Parity", () => {
  const enFlat = flattenKeys(enMessages);
  const esFlat = flattenKeys(esMxMessages);

  it("maintains 100% recursive key parity between en and es-MX", () => {
    expect(Object.keys(esFlat).sort()).toEqual(Object.keys(enFlat).sort());
  });

  it("maintains identical ICU interpolation placeholders across locales", () => {
    for (const key of Object.keys(enFlat)) {
      const enPlaceholders = extractPlaceholders(enFlat[key] ?? "");
      const esPlaceholders = extractPlaceholders(esFlat[key] ?? "");
      expect(esPlaceholders, `Mismatch on key: ${key}`).toEqual(enPlaceholders);
    }
  });

  it("ensures every namespace in messages/*.json is referenced in src/app or src/components", () => {
    const referenced = findReferencedNamespaces([
      path.resolve(process.cwd(), "src/app"),
      path.resolve(process.cwd(), "src/components"),
    ]);
    const defined = Object.keys(enMessages).sort();
    for (const ns of referenced) {
      expect(defined).toContain(ns);
    }
  });

  it("resolves every statically scannable translation key used in src", () => {
    const flat = new Set(Object.keys(enFlat));
    const problems: string[] = [];

    function walk(dir: string) {
      if (!fs.existsSync(dir)) return;
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const fullPath = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          walk(fullPath);
        } else if (entry.isFile() && /\.(ts|tsx)$/.test(entry.name)) {
          const relative = path.relative(process.cwd(), fullPath);
          const { missing, dynamic } = scanSourceForUnresolvedKeys(
            fs.readFileSync(fullPath, "utf8"),
            flat,
          );
          problems.push(...missing.map((m) => `${relative}: ${m}`));
          problems.push(...dynamic.map((d) => `${relative}: dynamic key ${d}`));
        }
      }
    }

    walk(path.resolve(process.cwd(), "src"));
    expect(problems).toEqual([]);
  });
});
