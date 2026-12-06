import type { Config } from "tailwindcss";

// Token contract: docs/specs/DESIGN-SYSTEM_SPEC.md §3.
// Components use semantic token utilities only (no palette classes). The mapping
// below is Tailwind v3-compatible; Tailwind 4 `@theme` follows the Next 16 upgrade.
export default {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        background: "hsl(var(--background) / <alpha-value>)",
        foreground: "hsl(var(--foreground) / <alpha-value>)",
        primary: "hsl(var(--primary) / <alpha-value>)",
        "primary-foreground": "hsl(var(--primary-foreground) / <alpha-value>)",
        muted: "hsl(var(--muted) / <alpha-value>)",
        "muted-foreground": "hsl(var(--muted-foreground) / <alpha-value>)",
        border: "hsl(var(--border) / <alpha-value>)",
      },
    },
  },
  plugins: [],
} satisfies Config;
