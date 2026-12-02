import path from "node:path";
import fs from "node:fs";
import { validateThemePack } from "../src/themes/pack-loader";

async function main() {
  const targetPath = process.argv[2];
  if (!targetPath) {
    console.error("Usage: npm run theme:import -- <path-to-theme-pack-module>");
    process.exit(1);
  }

  const resolvedPath = path.resolve(process.cwd(), targetPath);
  if (!fs.existsSync(resolvedPath)) {
    console.error(`Error: File not found at '${resolvedPath}'`);
    process.exit(1);
  }

  console.log(`[Theme Pack Importer] Loading pack from: ${resolvedPath}`);
  const importedModule = await import(resolvedPath);
  const pack = importedModule.default || importedModule.themePack || importedModule;

  const result = validateThemePack(pack);
  if (!result.valid) {
    console.error(`[Theme Pack Importer] Validation FAILED with ${result.errors.length} error(s):`);
    result.errors.forEach((err, i) => console.error(`  ${i + 1}. ${err}`));
    process.exit(1);
  }

  if (result.warnings.length > 0) {
    console.warn(`[Theme Pack Importer] Warnings:`);
    result.warnings.forEach((warn, i) => console.warn(`  ${i + 1}. ${warn}`));
  }

  console.log(`[Theme Pack Importer] Theme Pack '${pack.name}' (v${pack.version}) is VALID and ready for registry!`);
  if (pack.preset) {
    console.log(`  - Presets declared: ${pack.preset.id} (${pack.preset.name})`);
  }
  if (pack.slots) {
    console.log(`  - Slots overridden: ${Object.keys(pack.slots).join(", ")}`);
  }
}

main().catch((err) => {
  console.error("[Theme Pack Importer] Fatal error:", err);
  process.exit(1);
});
