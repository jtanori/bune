"use client";

import { useTranslations } from "next-intl";
import Link from "next/link";
import { useParams } from "next/navigation";

export function HeroSection() {
  const t = useTranslations("Home");
  const params = useParams();
  const locale = (params?.locale as string) || "en";

  return (
    <section className="relative overflow-hidden border-b border-zinc-200 bg-gradient-to-b from-zinc-50 to-white py-16 sm:py-24">
      <div className="mx-auto max-w-page px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <span className="inline-flex items-center rounded-full bg-zinc-900/5 px-3 py-1 text-xs font-semibold text-zinc-800 ring-1 ring-inset ring-zinc-900/10">
              {t("heroBadge")}
            </span>
            <h1 className="mt-6 text-4xl font-extrabold tracking-tight text-zinc-900 sm:text-6xl">
              {t("heroTitle")}
            </h1>
            <p className="mt-6 max-w-2xl text-lg leading-relaxed text-zinc-600">
              {t("heroSubtitle")}
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-4">
              <Link
                href={`/${locale}/catalog`}
                className="rounded-lg bg-zinc-900 px-6 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-zinc-800"
              >
                {t("shopCollection")}
              </Link>
              <Link
                href={`/${locale}/about`}
                className="rounded-lg border border-zinc-300 bg-white px-6 py-3 text-sm font-semibold text-zinc-900 transition hover:bg-zinc-50"
              >
                {t("ourStory")} →
              </Link>
            </div>
          </div>

          <div className="lg:col-span-5">
            <div className="relative overflow-hidden rounded-2xl border border-zinc-200 bg-zinc-900 p-8 text-white shadow-xl">
              <div className="flex items-center justify-between border-b border-zinc-800 pb-4">
                <span className="text-xs font-mono uppercase tracking-wider text-zinc-400">
                  COMMERCE CORE v1.0
                </span>
                <span className="inline-flex items-center rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-xs font-medium text-emerald-300">
                  Verified
                </span>
              </div>
              <div className="mt-6 space-y-4">
                <div className="rounded-lg bg-zinc-800/80 p-4">
                  <p className="text-xs font-mono text-zinc-400">01 / INVENTORY</p>
                  <p className="mt-1 text-sm font-semibold">SELECT FOR UPDATE Concurrency Safe</p>
                </div>
                <div className="rounded-lg bg-zinc-800/80 p-4">
                  <p className="text-xs font-mono text-zinc-400">02 / PAYMENTS</p>
                  <p className="mt-1 text-sm font-semibold">Stripe + Conekta + Replay Ledger</p>
                </div>
                <div className="rounded-lg bg-zinc-800/80 p-4">
                  <p className="text-xs font-mono text-zinc-400">03 / DIGITAL GOODS</p>
                  <p className="mt-1 text-sm font-semibold">Durable Async Queue + Presigned S3 PDFs</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
