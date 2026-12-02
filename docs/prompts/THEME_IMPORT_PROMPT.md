# Theme Import Prompt for Commerce Starter

~~~text
You are integrating a custom ThemePack into Commerce Starter.

1. Place the ThemePack in `src/themes/packs/<theme-name>/index.ts`.
2. Validate the pack by running:
   npm run theme:import -- src/themes/packs/<theme-name>/index.ts
3. In `src/config/store.config.ts`, set `theme.activePreset` to your pack preset's ID or register it in `src/app/[locale]/layout.tsx`.
~~~
