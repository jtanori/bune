"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { useParams } from "next/navigation";

export function FeaturedCategories() {
  const t = useTranslations("Home");
  const params = useParams();
  const locale = (params?.locale as string) || "en";

  const cards = [
    {
      title: t("categoryApparelTitle"),
      desc: t("categoryApparelDesc"),
      href: `/${locale}/catalog?category=apparel`,
      tag: "PHYSICAL",
    },
    {
      title: t("categoryDigitalTitle"),
      desc: t("categoryDigitalDesc"),
      href: `/${locale}/catalog?q=Architecture`,
      tag: "INSTANT PDF",
    },
  ];

  return (
    <section className="py-16 bg-white">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col justify-between sm:flex-row sm:items-end">
          <div>
            <h2 className="text-2xl font-bold tracking-tight text-zinc-900">{t("categoriesTitle")}</h2>
            <p className="mt-1 text-sm text-zinc-600">{t("categoriesSubtitle")}</p>
          </div>
        </div>

        <div className="mt-8 grid grid-cols-1 gap-6 sm:grid-cols-2">
          {cards.map((card) => (
            <Link
              key={card.title}
              href={card.href}
              className="group relative flex flex-col justify-between overflow-hidden rounded-2xl border border-zinc-200 bg-zinc-50 p-8 transition hover:border-zinc-900 hover:shadow-md"
            >
              <div>
                <span className="inline-block rounded-md bg-zinc-900 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-white">
                  {card.tag}
                </span>
                <h3 className="mt-4 text-xl font-bold text-zinc-900">{card.title}</h3>
                <p className="mt-2 text-sm text-zinc-600">{card.desc}</p>
              </div>
              <span className="mt-6 inline-flex items-center text-sm font-semibold text-zinc-900 group-hover:translate-x-1 transition-transform">
                {t("exploreCategory")} →
              </span>
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}
