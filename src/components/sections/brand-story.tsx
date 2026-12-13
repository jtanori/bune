import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";

export function BrandStory() {
  const t = useTranslations("Home");
  const locale = useLocale();
  return (
    <section className="mx-auto max-w-page px-4 sm:px-8 lg:px-16 xl:px-20">
      <div className="relative isolate flex flex-wrap items-center justify-between gap-4 overflow-hidden rounded-lg bg-surface-inverse px-6 py-6 text-fg-inverse md:px-10 lg:py-8">
        <svg
          aria-hidden="true"
          viewBox="0 0 600 200"
          className="pointer-events-none absolute inset-y-0 right-0 -z-10 h-full w-2/3 text-chart-1"
          preserveAspectRatio="xMidYMid slice"
          fill="none"
        >
          <defs>
            <linearGradient id="story-orbit">
              <stop stopColor="currentColor" stopOpacity="0" />
              <stop offset=".68" stopColor="currentColor" stopOpacity=".55" />
              <stop offset="1" stopColor="var(--chart-5)" stopOpacity=".1" />
            </linearGradient>
          </defs>
          <g stroke="url(#story-orbit)" transform="rotate(-26 300 100)">
            <ellipse cx="240" cy="111" rx="209" ry="108" strokeWidth="35" opacity=".28" />
            {[0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
              <ellipse
                key={i}
                cx="240"
                cy="111"
                rx={170 + i * 9}
                ry={74 + i * 8}
                opacity={1 - i * 0.1}
              />
            ))}
          </g>
        </svg>
        <div className="max-w-lg">
          <p className="text-3xs font-bold uppercase tracking-wider text-fg-inverse/80">
            {t("storyBadge")}
          </p>
          <h2 className="mt-1 text-balance text-xl font-bold tracking-heading sm:text-2xl">
            {t("storyTitle")}
          </h2>
        </div>
        <Button
          asChild
          variant="outline"
          className="border-fg-inverse/80 bg-surface-inverse text-fg-inverse transition-none hover:border-fg-inverse hover:bg-surface-page hover:text-fg-default active:bg-surface-selected active:text-fg-default focus-visible:ring-fg-inverse focus-visible:ring-offset-surface-inverse"
        >
          <Link href={`/${locale}/about`}>
            {t("storyCta")} <span aria-hidden="true">→</span>
          </Link>
        </Button>
      </div>
    </section>
  );
}
