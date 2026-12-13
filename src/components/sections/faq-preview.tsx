import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";

export function FaqPreview() {
  const t = useTranslations("Home");
  const locale = useLocale();
  const faqs = [
    { q: t("faq1Q"), a: t("faq1A") },
    { q: t("faq2Q"), a: t("faq2A") },
    { q: t("faq3Q"), a: t("faq3A") },
  ];
  return (
    <section className="mx-auto grid max-w-page gap-5 px-4 py-6 sm:px-8 md:grid-cols-[2fr_3fr] lg:px-16 xl:px-20 xl:py-8">
      <div>
        <p className="text-3xs font-bold uppercase tracking-wider text-fg-link">{t("faqTitle")}</p>
        <h2 className="mt-1 text-2xl font-bold tracking-heading xl:text-3xl">{t("faqSubtitle")}</h2>
        <Link
          href={`/${locale}/faq`}
          className="mt-2 inline-flex gap-2 py-1 text-xs font-semibold text-fg-link hover:underline"
        >
          {t("faqViewAll")} <span aria-hidden="true">→</span>
        </Link>
      </div>
      <div className="divide-y divide-border-subtle rounded-card border border-border-subtle bg-surface-card">
        {faqs.map((item) => (
          <details key={item.q} className="group">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-4 py-3 text-xs font-semibold hover:text-fg-link sm:text-sm [&::-webkit-details-marker]:hidden">
              {item.q}
              <svg
                className="h-icon-sm w-icon-sm shrink-0 transition-transform group-open:rotate-180"
                viewBox="0 0 16 16"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                aria-hidden="true"
              >
                <path d="m3 6 5 5 5-5" />
              </svg>
            </summary>
            <p className="px-4 pb-4 text-sm leading-relaxed text-fg-muted">{item.a}</p>
          </details>
        ))}
      </div>
    </section>
  );
}
