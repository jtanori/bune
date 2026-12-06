import { readFile, mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { gzipSync } from "node:zlib";
import { generateThemeCss } from "../src/themes/css-generator";
import { BUNDLED_THEME_PRESETS } from "../src/themes/preset-catalog";
import { THEME_PRESETS } from "../src/themes/presets";
import { BUNDLED_THEME_IDS } from "../src/themes/types";

const OUTPUT_PATH = resolve(process.cwd(), "src/themes/generated/themes.css");

function assertBundledThemeAllowlist(): void {
  const emitted = BUNDLED_THEME_PRESETS.map(({ id }) => id).sort();
  const allowed = [...BUNDLED_THEME_IDS].sort();
  if (emitted.length !== allowed.length || emitted.some((id, index) => id !== allowed[index])) {
    throw new Error(
      `Generated theme presets (${emitted.join(", ")}) do not match the cookie allowlist (${allowed.join(", ")})`,
    );
  }
}

function assertGeneratedCssBudget(gzipBytes: number): void {
  const corePresetIds = new Set(Object.keys(THEME_PRESETS));
  const additionalPackCount = BUNDLED_THEME_PRESETS.filter(({ id }) => !corePresetIds.has(id)).length;
  const budgetBytes = 15 * 1024 + additionalPackCount * 5 * 1024;
  if (gzipBytes > budgetBytes) {
    throw new Error(
      `Generated theme CSS is ${gzipBytes} bytes gzip; budget is ${budgetBytes} bytes gzip ` +
      `for ${corePresetIds.size} core presets and ${additionalPackCount} additional pack(s)`,
    );
  }
}

async function main(): Promise<void> {
  assertBundledThemeAllowlist();
  const css = generateThemeCss(BUNDLED_THEME_PRESETS);
  const byteLength = Buffer.byteLength(css);
  const gzipByteLength = gzipSync(css).byteLength;
  assertGeneratedCssBudget(gzipByteLength);

  if (process.argv.includes("--check")) {
    let current = "";
    try {
      current = await readFile(OUTPUT_PATH, "utf8");
    } catch {
      // A missing generated artifact is stale, reported identically to a diff.
    }

    if (current !== css) {
      console.error("Theme CSS is stale. Run `npm run theme:css` and include the generated file.");
      process.exitCode = 1;
      return;
    }

    console.log(`Theme CSS is current (${byteLength} bytes; ${gzipByteLength} bytes gzip).`);
    return;
  }

  await mkdir(resolve(OUTPUT_PATH, ".."), { recursive: true });
  await writeFile(OUTPUT_PATH, css, "utf8");
  console.log(`Wrote ${OUTPUT_PATH} (${byteLength} bytes; ${gzipByteLength} bytes gzip).`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
