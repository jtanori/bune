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

section "Secret-scan + advisory gate support files (G-S01, G-T02)"
# Canvases live in scripts/fixes/assets so the bundle is self-contained: the
# workflow job is useless without the config it reads and the checker it runs.
install_asset() {
  local src="scripts/fixes/assets/$1" dest="$2"
  if [ -f "$dest" ]; then
    skip "$dest" "already exists"
  elif [ "$APPLY" -eq 1 ]; then
    mkdir -p "$(dirname "$dest")"
    cp "$src" "$dest"
    N_WRITTEN=$((N_WRITTEN+1))
    printf '   %s %s  (from %s)\n' "+" "$dest" "$src"
  else
    planned "$dest" "(from $src; dry-run)"
  fi
}
install_asset gitleaks.toml .gitleaks.toml
install_asset audit-allowlist.json .github/audit-allowlist.json
install_asset check-dependency-audit.ts scripts/check-dependency-audit.ts

section "ci.yml — secret scan + dependency audit jobs"
if grep -q "gitleaks" .github/workflows/ci.yml; then
  skip ".github/workflows/ci.yml" "gitleaks job present"
else
  if [ "$APPLY" -eq 1 ]; then
    cat >> .github/workflows/ci.yml <<'YAML'

  # Audit G-S01: block commits that contain credentials. Runs on every push/PR.
  #
  # Deliberately the gitleaks *CLI*, not gitleaks/gitleaks-action. The action
  # requires a GITLEAKS_LICENSE for organization-owned repos and resolves the
  # owner type through the API, so it fails closed in ways that have nothing to
  # do with this repo's contents. The CLI is the same scanner, MIT-licensed,
  # pin-able, and reads the same .gitleaks.toml.
  security-scan:
    name: Secret scan (gitleaks)
    runs-on: ubuntu-latest
    steps:
      - name: Checkout Repository
        uses: actions/checkout@v4
        with:
          fetch-depth: 0

      # Pinned by version *and* checksum: a scanned-for-secrets job should not
      # itself pull a mutable binary.
      - name: Install gitleaks CLI
        env:
          GITLEAKS_VERSION: 8.28.0
          GITLEAKS_SHA256: a65b5253807a68ac0cafa4414031fd740aeb55f54fb7e55f386acb52e6a840eb
        run: |
          set -euo pipefail
          url="https://github.com/gitleaks/gitleaks/releases/download/v${GITLEAKS_VERSION}"
          curl -sSfL -o gitleaks.tar.gz "${url}/gitleaks_${GITLEAKS_VERSION}_linux_x64.tar.gz"
          echo "${GITLEAKS_SHA256}  gitleaks.tar.gz" | sha256sum -c -
          tar -xzf gitleaks.tar.gz gitleaks
          sudo install -m 0755 gitleaks /usr/local/bin/gitleaks
          gitleaks version

      # Full history on purpose: a secret committed and then deleted is still
      # leaked. Redaction keeps the value out of CI logs and the SARIF artifact.
      - name: Run gitleaks
        run: |
          gitleaks detect \
            --config .gitleaks.toml \
            --redact \
            --verbose \
            --exit-code=2 \
            --report-format=sarif \
            --report-path=gitleaks-results.sarif

      - name: Upload SARIF
        if: always()
        uses: actions/upload-artifact@v4
        with:
          name: gitleaks-results
          path: gitleaks-results.sarif
          if-no-files-found: ignore

  # Audit G-T02: fail on high/critical production dependency advisories.
  # `continue-on-error` is intentionally absent. Known, issue-owned advisories
  # are carried in .github/audit-allowlist.json with a reviewBy date; everything
  # else blocks, and an expired allowance blocks again. See
  # scripts/check-dependency-audit.ts for why this is not just `npm audit`.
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

      # Capture the report first: `npm audit` exits non-zero when it finds
      # anything, so piping it straight into the checker would short-circuit.
      - name: Collect npm audit report
        run: npm audit --omit=dev --json > npm-audit.json || true

      - name: Evaluate advisories (high and above)
        run: npx tsx scripts/check-dependency-audit.ts --report reports/audit/dependency-audit.md < npm-audit.json

      - name: Upload audit report
        if: always()
        uses: actions/upload-artifact@v4
        with:
          name: dependency-audit
          path: |
            npm-audit.json
            reports/audit/dependency-audit.md
          if-no-files-found: ignore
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
