"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { useParams } from "next/navigation";

export function BrandStory() {
  const t = useTranslations("Home");
  const params = useParams();
  const locale = (params?.locale as string) || "en";

  return (
    <section className="bg-zinc-900 py-20 text-white">
      <div className="mx-auto max-w-page px-4 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-3xl text-center">
          <span className="text-xs font-semibold uppercase tracking-widest text-zinc-400">
            {t("storyBadge")}
          </span>
          <h2 className="mt-3 text-3xl font-bold tracking-tight sm:text-4xl">{t("storyTitle")}</h2>
          <p className="mt-4 text-base leading-relaxed text-zinc-300">{t("storyBody")}</p>
          <div className="mt-8">
            <Link
              href={`/${locale}/about`}
              className="inline-flex items-center rounded-lg bg-white px-5 py-2.5 text-sm font-semibold text-zinc-900 hover:bg-zinc-100"
            >
              {t("storyCta")}
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
