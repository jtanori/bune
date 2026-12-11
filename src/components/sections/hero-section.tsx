"use client";

import { useTranslations } from "next-intl";
import Link from "next/link";
import { useParams } from "next/navigation";

export function HeroSection() {
  const t = useTranslations("Home");
  const params = useParams();
  const locale = (params?.locale as string) || "en";

  return (
    <section className="relative overflow-hidden border-b border-border-subtle bg-gradient-to-b from-surface-muted to-surface-page py-16 sm:py-24">
      <div className="mx-auto max-w-page px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <span className="inline-flex items-center rounded-full bg-surface-inverse/5 px-3 py-1 text-xs font-semibold text-fg-default ring-1 ring-inset ring-border-inverse/10">
              {t("heroBadge")}
            </span>
            <h1 className="mt-6 text-4xl font-extrabold tracking-tight text-fg-default sm:text-6xl">
              {t("heroTitle")}
            </h1>
            <p className="mt-6 max-w-2xl text-lg leading-relaxed text-fg-muted">
              {t("heroSubtitle")}
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-4">
              <Link
                href={`/${locale}/catalog`}
                className="rounded-lg bg-brand-primary px-6 py-3 text-sm font-semibold text-brand-primary-fg shadow-sm transition hover:bg-brand-primary-hover"
              >
                {t("shopCollection")}
              </Link>
              <Link
                href={`/${locale}/about`}
                className="rounded-lg border border-border-default bg-surface-card px-6 py-3 text-sm font-semibold text-fg-default transition hover:bg-surface-hover"
              >
                {t("ourStory")} →
              </Link>
            </div>
          </div>

          <div className="lg:col-span-5">
            <div className="relative overflow-hidden rounded-2xl border border-border-inverse/20 bg-surface-inverse p-8 text-fg-inverse shadow-xl">
              <div className="flex items-center justify-between border-b border-border-inverse/20 pb-4">
                <span className="text-xs font-mono uppercase tracking-wider text-fg-inverse/70">
                  COMMERCE CORE v1.0
                </span>
                <span className="inline-flex items-center rounded-full bg-status-success-bg px-2.5 py-0.5 text-xs font-medium text-status-success-fg">
                  Verified
                </span>
              </div>
              <div className="mt-6 space-y-4">
                <div className="rounded-lg bg-fg-inverse/10 p-4">
                  <p className="text-xs font-mono text-fg-inverse/70">01 / INVENTORY</p>
                  <p className="mt-1 text-sm font-semibold">SELECT FOR UPDATE Concurrency Safe</p>
                </div>
                <div className="rounded-lg bg-fg-inverse/10 p-4">
                  <p className="text-xs font-mono text-fg-inverse/70">02 / PAYMENTS</p>
                  <p className="mt-1 text-sm font-semibold">Stripe + Conekta + Replay Ledger</p>
                </div>
                <div className="rounded-lg bg-fg-inverse/10 p-4">
                  <p className="text-xs font-mono text-fg-inverse/70">03 / DIGITAL GOODS</p>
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
