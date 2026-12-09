import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { resolveUnsubscribeTarget } from "@/modules/marketing/unsubscribe-service";
import { confirmUnsubscribeAction } from "@/app/actions/unsubscribe";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { NativeHiddenInput } from "@/components/ui/hidden-input";

export const dynamic = "force-dynamic";

const HiddenField = NativeHiddenInput;

interface UnsubscribePageProps {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ token?: string; status?: string }>;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Unsubscribe" });
  // A one-time opt-out page should never be indexed or previewed in a search
  // result; the token in the URL must not leak through crawlers.
  return { title: t("title"), robots: { index: false, follow: false } };
}

/**
 * Newsletter unsubscribe (ISS-127 AC-06).
 *
 * The rule that shapes this page: **GET never mutates**. A mail scanner, a link
 * preview bot or a browser prefetch that follows the URL in an email sees the
 * confirmation form and the masked address; only the POST that a human presses
 * flips the row. The POST is idempotent, and its outcome is reported from
 * `?status=` after a redirect, so a reload shows the result instead of
 * re-submitting.
 *
 * Token failures each get their own copy — "expired" and "this link is not
 * valid" need different next steps, and a generic error would tell the
 * subscriber nothing they can act on.
 */
export default async function UnsubscribePage({ params, searchParams }: UnsubscribePageProps) {
  const { locale } = await params;
  const { token, status } = await searchParams;
  const t = await getTranslations({ locale, namespace: "Unsubscribe" });

  const done = status
    ? {
        unsubscribed: { tone: "success" as const, body: t("doneUnsubscribed") },
        already_unsubscribed: { tone: "success" as const, body: t("doneAlready") },
        not_found: { tone: "success" as const, body: t("doneNotOnList") },
        expired: { tone: "warning" as const, body: t("errorExpired") },
        invalid: { tone: "danger" as const, body: t("errorInvalid") },
        unavailable: { tone: "warning" as const, body: t("errorUnavailable") },
        error: { tone: "danger" as const, body: t("errorRetry") },
      }[status] ?? null
    : null;

  const target = done ? null : resolveUnsubscribeTarget(token);

  return (
    // Token utilities only: this route is audited by
    // `scripts/audit/design-system.ts`, so raw palette classes and raw control
    // elements would count as new violations. The hidden inputs go through
    // `NativeHiddenInput`, which renders the one element `Input` deliberately
    // does not accept (`type="hidden"` is not a control and has no label).
    <div className="mx-auto max-w-prose space-y-6 px-4 py-16 sm:px-6 lg:px-8">
      <header className="space-y-2">
        <h1 className="font-heading text-3xl font-bold text-fg-default">{t("title")}</h1>
        <p className="text-base text-fg-muted">{t("subtitle")}</p>
      </header>

      <div className="space-y-6">
        {done && (
          <Alert
            tone={done.tone}
            live={done.tone === "success" ? "polite" : "assertive"}
            data-testid={`unsubscribe-status-${status}`}
          >
            {done.body}
          </Alert>
        )}

        {!done && target?.kind === "valid" && (
          <section className="space-y-4 rounded-card border border-border-subtle bg-surface-card p-card">
            <p className="text-sm text-fg-default" data-testid="unsubscribe-target">
              {t("confirmBody", { email: target.maskedEmail })}
            </p>
            <form action={confirmUnsubscribeAction} data-testid="unsubscribe-form" className="space-y-4">
              <HiddenField name="locale" value={locale} />
              <HiddenField name="token" value={token ?? ""} />
              <Button type="submit" variant="primary" data-testid="unsubscribe-confirm">
                {t("confirmButton")}
              </Button>
            </form>
            <p className="text-xs text-fg-subtle">{t("confirmHint")}</p>
          </section>
        )}

        {!done && target?.kind === "expired" && (
          <Alert tone="warning" live="assertive" data-testid="unsubscribe-expired">
            {t("errorExpired")}
          </Alert>
        )}

        {!done && target?.kind === "invalid" && (
          <Alert tone="danger" live="assertive" data-testid="unsubscribe-invalid">
            {t("errorInvalid")}
          </Alert>
        )}

        {!done && target?.kind === "unavailable" && (
          <Alert tone="warning" live="assertive" data-testid="unsubscribe-unavailable">
            {t("errorUnavailable")}
          </Alert>
        )}
      </div>
    </div>
  );
}
