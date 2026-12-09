"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { ErrorTemplate } from "@/components/surfaces/error-template";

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
  // The boundary sits inside `[locale]`, so the active locale is available from
  // the provider rather than parsed out of a path that may be rewritten.
  const locale = useLocale();

  useEffect(() => {
    // Structured logging arrives with ISS-158; keep the digest so a support
    // ticket can be correlated with a server log line.
    console.error("[route-error]", { digest: error.digest, message: error.message });
  }, [error]);

  return (
    <ErrorTemplate
      title={t("title")}
      description={t("body")}
      actions={
        <>
          <Button type="button" onClick={reset}>
            {t("retry")}
          </Button>
          <Button asChild variant="outline">
            <Link href="/">{t("home")}</Link>
          </Button>
          {/* ISS-164: "retry" is the wrong only option when the cause is an
              outage. This gives the visitor a page that says whether it is
              them or the store, without needing to find the footer. */}
          <Button asChild variant="ghost">
            <Link href={`/${locale}/status`}>{t("statusLink")}</Link>
          </Button>
        </>
      }
    >
      {error.digest ? (
        <p className="font-mono text-xs text-fg-muted">
          {t("reference")}: {error.digest}
        </p>
      ) : null}
    </ErrorTemplate>
  );
}
