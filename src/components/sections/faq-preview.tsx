"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { useParams } from "next/navigation";

export function FaqPreview() {
  const t = useTranslations("Home");
  const params = useParams();
  const locale = (params?.locale as string) || "en";

  const faqs = [
    { q: t("faq1Q"), a: t("faq1A") },
    { q: t("faq2Q"), a: t("faq2A") },
    { q: t("faq3Q"), a: t("faq3A") },
  ];

  return (
    <section className="py-16 bg-white border-t border-zinc-200">
      <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8">
        <div className="flex items-end justify-between">
          <div>
            <h2 className="text-2xl font-bold text-zinc-900">{t("faqTitle")}</h2>
            <p className="mt-1 text-sm text-zinc-600">{t("faqSubtitle")}</p>
          </div>
          <Link href={`/${locale}/faq`} className="text-sm font-semibold text-zinc-900 hover:underline">
            {t("faqViewAll")} →
          </Link>
        </div>
        <div className="mt-8 divide-y divide-zinc-200 rounded-xl border border-zinc-200 bg-zinc-50/50">
          {faqs.map((item) => (
            <div key={item.q} className="p-6">
              <h3 className="text-sm font-bold text-zinc-900">{item.q}</h3>
              <p className="mt-2 text-sm text-zinc-600">{item.a}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
