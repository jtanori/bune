import { getTranslations } from "next-intl/server";
import type { Metadata } from "next";
import { buildPageMetadata } from "@/modules/seo/metadata";
import { CommerceScreen } from "@/themes/screen-registry";
import { toInstitutionalScreenProps } from "@/themes/screen-props";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Pages" });
  return buildPageMetadata({
    locale,
    path: "/about",
    title: t("aboutTitle"),
    description: t("aboutSubtitle"),
  });
}

export default async function AboutPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Pages" });

  const content = (
    <div className="mx-auto max-w-5xl px-4 py-16 sm:px-6 lg:px-8">
      <div className="max-w-3xl">
        <h1 className="text-4xl font-extrabold tracking-tight text-zinc-900">{t("aboutTitle")}</h1>
        <p className="mt-4 text-lg text-zinc-600">{t("aboutSubtitle")}</p>
      </div>

      <div className="mt-12 rounded-2xl border border-zinc-200 bg-zinc-50 p-8">
        <h2 className="text-xl font-bold text-zinc-900">{t("aboutMissionTitle")}</h2>
        <p className="mt-3 text-sm leading-relaxed text-zinc-600">{t("aboutMissionBody")}</p>
      </div>

      <div className="mt-12">
        <h2 className="text-2xl font-bold text-zinc-900">{t("aboutValuesTitle")}</h2>
        <div className="mt-6 grid grid-cols-1 gap-6 sm:grid-cols-3">
          {[
            { title: t("aboutValue1Title"), body: t("aboutValue1Body") },
            { title: t("aboutValue2Title"), body: t("aboutValue2Body") },
            { title: t("aboutValue3Title"), body: t("aboutValue3Body") },
          ].map((v) => (
            <div key={v.title} className="rounded-xl border border-zinc-200 bg-white p-6 shadow-xs">
              <h3 className="text-base font-bold text-zinc-900">{v.title}</h3>
              <p className="mt-2 text-xs leading-relaxed text-zinc-600">{v.body}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );

  return (
    <CommerceScreen
      name="AboutScreen"
      props={toInstitutionalScreenProps({
        locale,
        title: t("aboutTitle"),
        description: t("aboutSubtitle"),
        children: content,
      })}
      fallback={content}
    />
  );
}
