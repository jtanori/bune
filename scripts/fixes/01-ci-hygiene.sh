#!/usr/bin/env bash
# Fix 01 — CI hygiene (GLOBAL-AUDIT G-S01, G-T01, G-T02, G-T03)
#   * .github/dependabot.yml            (weekly npm + actions updates)
#   * ci.yml "security-scan" job        (gitleaks secret scanning)
#   * ci.yml "dependency-audit" job     (npm audit --omit=dev, high+)
#   * vitest.config.ts coverage block   (thresholds, ratchet-up baseline)
#   * package.json "test:coverage" script
#
# Safe by default: dry-run. Apply with --apply.
# After --apply: run `npm i -D @vitest/coverage-v8` so coverage gates can run.
. "$(dirname "$0")/lib.sh"
banner "Fix 01 — CI hygiene: secret scan, Dependabot, audit gate, coverage thresholds"

section "Dependabot"
if [ -f .github/dependabot.yml ]; then
  skip ".github/dependabot.yml" "already exists"
else
  write_file .github/dependabot.yml <<'YAML'
version: 2
# Audit G-T03: automated dependency + action updates (grouped, weekly).
# Security advisories are opened immediately regardless of schedule.
updates:
  - package-ecosystem: npm
    directory: "/"
    schedule:
      interval: weekly
      day: monday
      time: "06:00"
      timezone: "America/Mexico_City"
    open-pull-requests-limit: 5
    versioning-strategy: increase
    groups:
      production-dependencies:
        dependency-type: production
        update-types: [patch, minor]
      development-dependencies:
        dependency-type: development
        update-types: [patch, minor]
    ignore:
      # Canvas/native build tooling is pinned by the Playwright image.
      - dependency-name: "canvas"
  - package-ecosystem: github-actions
    directory: "/"
    schedule:
      interval: weekly
    open-pull-requests-limit: 3
    groups:
      actions:
        patterns: ["*"]
YAML
fi

section "ci.yml — secret scan + dependency audit jobs"
if grep -q "gitleaks" .github/workflows/ci.yml; then
  skip ".github/workflows/ci.yml" "gitleaks job present"
else
  if [ "$APPLY" -eq 1 ]; then
    cat >> .github/workflows/ci.yml <<'YAML'

  # Audit G-S01: block commits that contain credentials. Runs on every push/PR.
  security-scan:
    name: Secret scan (gitleaks)
    runs-on: ubuntu-latest
    steps:
      - name: Checkout Repository
        uses: actions/checkout@v4
        with:
          fetch-depth: 0

      - name: gitleaks
        uses: gitleaks/gitleaks-action@v2
        env:
          GITHUB_TOKEN: ${{ secrets.GITHUB_TOKEN }}

  # Audit G-T02: fail on high/critical production dependency advisories.
  # `continue-on-error` is intentionally absent: a known-high CVE must block.
  dependency-audit:
    name: Dependency audit (npm, production)
    runs-on: ubuntu-latest
    steps:
      - name: Checkout Repository
        uses: actions/checkout@v4

      - name: Setup Node.js 20
        uses: actions/setup-node@v4
        with:
          node-version: 20
          cache: npm

      - name: Install Dependencies
        run: npm ci

      - name: npm audit (production, high and above)
        run: npm audit --omit=dev --audit-level=high
YAML
    N_WRITTEN=$((N_WRITTEN+1)); planned ".github/workflows/ci.yml" "appended security-scan + dependency-audit"
  else
    planned ".github/workflows/ci.yml" "append security-scan + dependency-audit (dry-run)"
  fi
fi

section "vitest.config.ts — coverage thresholds (G-T01)"
if grep -q "thresholds" vitest.config.ts; then
  skip "vitest.config.ts" "thresholds present"
else
  replace_in vitest.config.ts '    poolOptions: {
      forks: {
        isolate: false,
      },
    },
  },' '    poolOptions: {
      forks: {
        isolate: false,
      },
    },
    // Audit G-T01: coverage floors, ratcheted up as Sprint 0/1 issues land.
    // Run with `npm run test:coverage` (requires @vitest/coverage-v8).
    coverage: {
      provider: "v8",
      reporter: ["text-summary", "lcov"],
      include: ["src/**/*.{ts,tsx}"],
      exclude: ["src/**/*.d.ts", "src/themes/**", "src/**/types.ts"],
      thresholds: {
        lines: 60,
        functions: 60,
        branches: 50,
        statements: 60,
      },
    },
  },' "coverage thresholds"
fi

section "package.json — test:coverage script"
if grep -q '"test:coverage"' package.json; then
  skip "package.json" "test:coverage present"
else
  replace_in package.json '"test:integration": "vitest run tests/integration",' '"test:integration": "vitest run tests/integration",
    "test:coverage": "vitest run tests/unit --coverage",' "test:coverage script"
fi

section "Follow-up"
info "After --apply: npm i -D @vitest/coverage-v8"
info "Then: npm run test:coverage  (expect <60% initially → tune floors up, never down)"

summary
