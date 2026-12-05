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
