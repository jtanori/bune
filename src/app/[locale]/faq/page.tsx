import { getTranslations } from "next-intl/server";
import { CommerceScreen } from "@/themes/screen-registry";
import { toInstitutionalScreenProps } from "@/themes/screen-props";

export default async function FaqPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const tPages = await getTranslations({ locale, namespace: "Pages" });
  const tHome = await getTranslations({ locale, namespace: "Home" });

  const faqs = [
    { q: tHome("faq1Q"), a: tHome("faq1A") },
    { q: tHome("faq2Q"), a: tHome("faq2A") },
    { q: tHome("faq3Q"), a: tHome("faq3A") },
  ];

  const content = (
    <div className="mx-auto max-w-4xl px-4 py-16 sm:px-6 lg:px-8">
      <h1 className="text-3xl font-extrabold text-zinc-900">{tPages("faqPageTitle")}</h1>
      <p className="mt-2 text-base text-zinc-600">{tPages("faqPageSubtitle")}</p>

      <div className="mt-8 space-y-4">
        {faqs.map((item) => (
          <div key={item.q} className="rounded-xl border border-zinc-200 bg-white p-6 shadow-xs">
            <h2 className="text-base font-bold text-zinc-900">{item.q}</h2>
            <p className="mt-2 text-sm text-zinc-600">{item.a}</p>
          </div>
        ))}
      </div>
    </div>
  );

  return (
    <CommerceScreen
      name="FaqScreen"
      props={toInstitutionalScreenProps({
        locale,
        title: tPages("faqPageTitle"),
        description: tPages("faqPageSubtitle"),
      })}
      fallback={content}
    />
  );
}
