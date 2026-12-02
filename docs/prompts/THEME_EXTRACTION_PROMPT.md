# Theme Extraction Prompt for AI Coding Agents

~~~text
You are an expert design systems engineer.
Analyze this codebase's visual styling, colors, typography, buttons, cards, and header/footer elements.

Extract and produce a self-contained ThemePack object compatible with Commerce Starter:

1. Identify color tokens: primary, secondary, accent, background, surface, border, muted.
2. Identify font families: sans, serif, mono.
3. Export a `ThemePack` containing:
   - `name`: string identifier
   - `version`: "1.0.0"
   - `preset`: ThemePreset with tokens
   - `slots`: (Optional) Custom React components for 'hero', 'product-card', 'navbar', 'footer'.

Ensure all components adhere to the contracts defined in `@/themes/slot-contracts`.
~~~
