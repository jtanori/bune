import { getTranslations } from "next-intl/server";
import type { Metadata } from "next";
import { buildPageMetadata } from "@/modules/seo/metadata";
import { ContactContent } from "@/components/sections/contact-content";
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
    path: "/contact",
    title: t("contactTitle"),
    description: t("contactSubtitle"),
  });
}

export default async function ContactPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Pages" });

  const content = <ContactContent />;

  return (
    <CommerceScreen
      name="ContactScreen"
      props={toInstitutionalScreenProps({
        locale,
        title: t("contactTitle"),
        description: t("contactSubtitle"),
        children: content,
      })}
      fallback={content}
    />
  );
}
