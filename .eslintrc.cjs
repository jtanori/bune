/**
 * ESLint configuration for the whole repository.
 *
 * 2026-12-10 (ISS-193): tests intentionally render raw `<a>` fixtures to assert
 * the resulting markup (for example Button `asChild` and EmptyState actions).
 * `@next/next/no-html-link-for-pages` assumes application navigation code, not
 * a static-markup fixture, so it is disabled only under tests/. The application
 * lint gate (`scripts/lint.sh`) and every other rule remain unchanged.
 */
module.exports = {
  extends: ["next/core-web-vitals"],
  ignorePatterns: ["node_modules/", ".next/", "reports/", "coverage/"],
  overrides: [
    {
      files: ["tests/**/*.{js,jsx,mjs,cjs,ts,tsx}"],
      rules: {
        "@next/next/no-html-link-for-pages": "off",
      },
    },
  ],
};
