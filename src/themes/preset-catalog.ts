import { atelierSampleThemePack } from "./packs/atelier-sample";
import { buneRetailThemePack } from "./packs/bune-retail";
import { THEME_PRESETS } from "./presets";
import type { ThemePreset } from "./types";

const samplePreset = atelierSampleThemePack.preset;
if (!samplePreset) throw new Error("The bundled atelier-sample pack must declare a token preset");

const buneRetailPreset = buneRetailThemePack.preset;
if (!buneRetailPreset) throw new Error("The bundled bune-retail pack must declare a token preset");

/** Every preset with emitted CSS is listed here and in the cookie allowlist. */
export const BUNDLED_THEME_PRESETS: readonly ThemePreset[] = [
  ...Object.values(THEME_PRESETS),
  samplePreset,
  buneRetailPreset,
];
