import { getTranslations } from "next-intl/server";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { buildPageMetadata } from "@/modules/seo/metadata";
import { CommerceScreen } from "@/themes/screen-registry";
import { toInstitutionalScreenProps } from "@/themes/screen-props";
import { serializeJsonLd } from "@/modules/seo/json-ld";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Pages" });
  return buildPageMetadata({
    locale,
    path: "/faq",
    title: t("faqPageTitle"),
    description: t("faqPageSubtitle"),
  });
}

export default async function FaqPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  const tPages = await getTranslations({ locale, namespace: "Pages" });
  const tHome = await getTranslations({ locale, namespace: "Home" });

  const faqs = [
    { q: tHome("faq1Q"), a: tHome("faq1A") },
    { q: tHome("faq2Q"), a: tHome("faq2A") },
    { q: tHome("faq3Q"), a: tHome("faq3A") },
  ];

  // Audit F-SEO03: FAQPage structured data, built from the rendered Q&A so it
  // can never drift from visible copy.
  const faqJsonLd = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs.map((item) => ({
      "@type": "Question",
      name: item.q,
      acceptedAnswer: { "@type": "Answer", text: item.a },
    })),
  };

  const content = (
    <div className="mx-auto max-w-4xl px-4 py-16 sm:px-6 lg:px-8">
      <h1 className="text-3xl font-extrabold text-fg-default">{tPages("faqPageTitle")}</h1>
      <p className="mt-2 text-base text-fg-muted">{tPages("faqPageSubtitle")}</p>

      <div className="mt-8 space-y-4">
        {faqs.map((item) => (
          <div
            key={item.q}
            className="rounded-xl border border-border-subtle bg-surface-card p-6 shadow-xs"
          >
            <h2 className="text-base font-bold text-fg-default">{item.q}</h2>
            <p className="mt-2 text-sm text-fg-muted">{item.a}</p>
          </div>
        ))}
      </div>
    </div>
  );

  return (
    <>
      <script
        type="application/ld+json"
        nonce={nonce}
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(faqJsonLd) }}
      />
      <CommerceScreen
        name="FaqScreen"
        props={toInstitutionalScreenProps({
          locale,
          title: tPages("faqPageTitle"),
          description: tPages("faqPageSubtitle"),
          children: content,
        })}
        fallback={content}
      />
    </>
  );
}
