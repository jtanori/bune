#!/usr/bin/env bash
# Fix 05 — Error boundaries + loading states (GLOBAL-AUDIT G-E01, F-P03)
#   * src/app/[locale]/error.tsx        route-level, localized, retryable
#   * src/app/global-error.tsx          root fallback, logs the digest
#   * src/app/[locale]/catalog/loading.tsx
#   * src/app/[locale]/products/[slug]/loading.tsx
# Existing files are never overwritten.
. "$(dirname "$0")/lib.sh"
banner "Fix 05 — Error boundaries and loading skeletons"

section "Route error boundary"
if [ -f "src/app/[locale]/error.tsx" ]; then
  skip "src/app/[locale]/error.tsx" "already exists"
else
  write_file "src/app/[locale]/error.tsx" <<'TSX'
"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";

/**
 * Route-level error boundary (audit G-E01). Without this file every thrown
 * server component rendered Next's default page: no recovery, no correlation.
 *
 * When ISS-158 lands, replace the console call with the structured logger and
 * report `error.digest` to the error tracker.
 */
export default function LocaleError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const t = useTranslations("Errors");

  useEffect(() => {
    // Structured logging arrives with ISS-158; keep the digest so a support
    // ticket can be correlated with a server log line.
    console.error("[route-error]", { digest: error.digest, message: error.message });
  }, [error]);

  return (
    <main className="mx-auto flex min-h-[60vh] max-w-xl flex-col items-center justify-center px-4 py-16 text-center">
      <h1 className="text-2xl font-extrabold tracking-tight text-zinc-900">{t("title")}</h1>
      <p className="mt-3 text-sm text-zinc-600">{t("body")}</p>
      {error.digest ? (
        <p className="mt-2 font-mono text-xs text-zinc-400">
          {t("reference")}: {error.digest}
        </p>
      ) : null}
      <div className="mt-6 flex gap-3">
        <button
          type="button"
          onClick={reset}
          className="rounded-lg bg-zinc-900 px-4 py-2 text-sm font-semibold text-white hover:bg-zinc-700"
        >
          {t("retry")}
        </button>
        <Link
          href="/"
          className="rounded-lg border border-zinc-300 px-4 py-2 text-sm font-semibold text-zinc-700 hover:bg-zinc-50"
        >
          {t("home")}
        </Link>
      </div>
    </main>
  );
}
TSX
fi

section "Root global error"
if [ -f "src/app/global-error.tsx" ]; then
  skip "src/app/global-error.tsx" "already exists"
else
  write_file "src/app/global-error.tsx" <<'TSX'
"use client";

import { useEffect } from "react";

/**
 * Last-resort boundary (audit G-E01): a throw in the root layout escapes
 * `[locale]/error.tsx`, so this file must be self-contained — no next-intl,
 * no providers, inline styles only.
 */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[global-error]", { digest: error.digest, message: error.message });
  }, [error]);

  return (
    <html lang="en">
      <body style={{ margin: 0, fontFamily: "system-ui, sans-serif", background: "#fafafa" }}>
        <main
          style={{
            display: "flex",
            minHeight: "100vh",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            padding: "2rem",
            textAlign: "center",
            color: "#18181b",
          }}
        >
          <h1 style={{ fontSize: "1.5rem", fontWeight: 800 }}>Something went wrong</h1>
          <p style={{ marginTop: "0.75rem", fontSize: "0.875rem", color: "#52525b" }}>
            The page could not be rendered. Please retry — if it keeps failing, contact support.
          </p>
          {error.digest ? (
            <p style={{ marginTop: "0.5rem", fontSize: "0.75rem", fontFamily: "monospace", color: "#a1a1aa" }}>
              Reference: {error.digest}
            </p>
          ) : null}
          <button
            type="button"
            onClick={reset}
            style={{
              marginTop: "1.5rem",
              padding: "0.5rem 1rem",
              borderRadius: "0.5rem",
              border: "none",
              background: "#18181b",
              color: "#fff",
              fontSize: "0.875rem",
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            Try again
          </button>
        </main>
      </body>
    </html>
  );
}
TSX
fi

section "Loading skeletons"
if [ -f "src/app/[locale]/catalog/loading.tsx" ]; then
  skip "src/app/[locale]/catalog/loading.tsx" "already exists"
else
  write_file "src/app/[locale]/catalog/loading.tsx" <<'TSX'
/** Catalog loading skeleton (audit F-P03). Mirrors the 12-card grid. */
export default function CatalogLoading() {
  return (
    <div className="mx-auto max-w-7xl animate-pulse px-4 py-12 sm:px-6 lg:px-8">
      <div className="h-8 w-56 rounded bg-zinc-200" />
      <div className="mt-2 h-4 w-96 max-w-full rounded bg-zinc-100" />
      <div className="mt-8 flex gap-3">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="h-9 w-28 rounded-lg bg-zinc-100" />
        ))}
      </div>
      <div className="mt-8 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 12 }).map((_, i) => (
          <div key={i} className="overflow-hidden rounded-xl border border-zinc-200">
            <div className="aspect-square bg-zinc-100" />
            <div className="space-y-2 p-4">
              <div className="h-4 w-3/4 rounded bg-zinc-200" />
              <div className="h-4 w-1/3 rounded bg-zinc-100" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
TSX
fi

if [ -f "src/app/[locale]/products/[slug]/loading.tsx" ]; then
  skip "src/app/[locale]/products/[slug]/loading.tsx" "already exists"
else
  write_file "src/app/[locale]/products/[slug]/loading.tsx" <<'TSX'
/** PDP loading skeleton (audit F-P03). Mirrors gallery + buy-box columns. */
export default function ProductLoading() {
  return (
    <div className="mx-auto max-w-7xl animate-pulse px-4 py-12 sm:px-6 lg:px-8">
      <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <div className="aspect-square rounded-2xl bg-zinc-100" />
        </div>
        <div className="space-y-4 lg:col-span-5">
          <div className="h-3 w-40 rounded bg-zinc-100" />
          <div className="h-8 w-4/5 rounded bg-zinc-200" />
          <div className="h-6 w-24 rounded bg-zinc-100" />
          <div className="h-20 w-full rounded bg-zinc-100" />
          <div className="h-11 w-full rounded-lg bg-zinc-200" />
        </div>
      </div>
    </div>
  );
}
TSX
fi

section "Errors i18n namespace (en + es-MX, parity preserved)"
if grep -q '"Errors"' messages/en.json; then
  skip "messages/*.json" "Errors namespace present"
else
  if [ "$APPLY" -eq 1 ]; then
    python3 - <<'PY'
import json, pathlib
KEYS = {
    "title": ("Something went wrong", "Algo salió mal"),
    "body": (
        "An unexpected error occurred while rendering this page. Please retry.",
        "Ocurrió un error inesperado al mostrar esta página. Inténtalo de nuevo.",
    ),
    "retry": ("Try again", "Reintentar"),
    "home": ("Back to store", "Volver a la tienda"),
    "reference": ("Reference", "Referencia"),
}
for path, idx in (("messages/en.json", 0), ("messages/es-MX.json", 1)):
    p = pathlib.Path(path)
    data = json.loads(p.read_text())
    ns = data.setdefault("Errors", {})
    for key, values in KEYS.items():
        ns.setdefault(key, values[idx])
    p.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n")
    print(f"   + {path}  (Errors namespace)")
PY
    N_WRITTEN=$((N_WRITTEN+1)); planned "messages/{en,es-MX}.json" "Errors namespace"
  else
    planned "messages/{en,es-MX}.json" "Errors namespace (dry-run)"
  fi
fi

summary
