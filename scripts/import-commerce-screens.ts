import path from "node:path";
import fs from "node:fs";
import { validateCommerceScreensPack } from "../src/themes/screen-registry";

async function main() {
  const targetPath = process.argv[2];
  if (!targetPath) {
    console.error("Usage: npm run screens:import -- <path-to-screens-pack-module>");
    process.exit(1);
  }

  const resolvedPath = path.resolve(process.cwd(), targetPath);
  if (!fs.existsSync(resolvedPath)) {
    console.error(`Error: File not found at '${resolvedPath}'`);
    process.exit(1);
  }

  console.log(`[Commerce Screens Importer] Loading screens pack from: ${resolvedPath}`);
  const importedModule = await import(resolvedPath);
  const pack = importedModule.default || importedModule.commerceScreensPack || importedModule;

  const result = validateCommerceScreensPack(pack);
  if (!result.valid) {
    console.error(`[Commerce Screens Importer] Validation FAILED with ${result.errors.length} error(s):`);
    result.errors.forEach((err, i) => console.error(`  ${i + 1}. ${err}`));
    process.exit(1);
  }

  if (result.warnings.length > 0) {
    console.warn(`[Commerce Screens Importer] Warnings:`);
    result.warnings.forEach((warn, i) => console.warn(`  ${i + 1}. ${warn}`));
  }

  console.log(`[Commerce Screens Importer] Commerce Screens Pack '${pack.name}' (v${pack.version}) is VALID and ready for registry!`);
  if (pack.screens) {
    console.log(`  - Screens provided: ${Object.keys(pack.screens).join(", ")}`);
  }
}

main().catch((err) => {
  console.error("[Commerce Screens Importer] Fatal error:", err);
  process.exit(1);
});
