"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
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
