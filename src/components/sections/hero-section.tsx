import Link from "next/link";
import { cn } from "@/lib/cn";
import type { HeroSlotProps } from "@/themes/slot-contracts";
import { ProductPhoto } from "@/components/catalog/product-photo";
import { Button } from "@/components/ui/button";
import { Money } from "@/components/ui/money";

/** Decorative folds follow the active semantic colors in light and dark mode. */
function HeroWaves() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 1000 360"
      preserveAspectRatio="none"
      className="pointer-events-none absolute bottom-0 right-0 h-1/2 w-full text-brand-accent max-md:[mask-image:linear-gradient(transparent,currentColor_22%)] md:h-full md:w-3/5"
      fill="none"
    >
      <defs>
        <linearGradient id="hero-wash" x1="0" y1="0" x2=".94" y2=".46">
          <stop stopColor="currentColor" stopOpacity="0" />
          <stop offset=".62" stopColor="currentColor" stopOpacity=".15" />
          <stop offset="1" stopColor="currentColor" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="hero-fold" x1=".3" y1="0" x2=".68" y2=".93">
          <stop stopColor="currentColor" stopOpacity="0" />
          <stop offset=".64" stopColor="currentColor" stopOpacity=".1" />
          <stop offset=".93" stopColor="currentColor" stopOpacity=".42" />
          <stop offset="1" stopColor="currentColor" stopOpacity=".16" />
        </linearGradient>
        <linearGradient id="hero-ribbon" x1=".18" y1="1" x2=".9" y2=".14">
          <stop stopColor="currentColor" stopOpacity="0" />
          <stop offset=".5" stopColor="currentColor" stopOpacity=".38" />
          <stop offset="1" stopColor="var(--chart-5)" stopOpacity=".6" />
        </linearGradient>
      </defs>
      <path fill="url(#hero-wash)" d="M0 346Q104 108 430 0h570v360H0Z" />
      <path fill="url(#hero-fold)" d="M70 360C42 270 348 186 710 0h290v360Z" opacity=".54" />
      <path fill="url(#hero-wash)" d="M130 360C510 256 614 34 938 0h62v360Z" />
      <path fill="url(#hero-fold)" d="M8 360C502 350 592 135 1000 49v311Z" />
      <path fill="url(#hero-ribbon)" d="M180 360C590 306 642 247 1000 159v201Z" />
      <path
        fill="var(--surface-page)"
        fillOpacity=".64"
        d="M558 360C804 279 836 232 1000 196v164Z"
      />
      <path fill="url(#hero-wash)" d="M614 360C890 251 901 220 1000 215v145Z" />
    </svg>
  );
}

/** One route-resolved feature. The fallback and the pack share the data and destinations. */
export function HeroSection({
  variant,
  title,
  subtitle,
  badge,
  image,
  price,
  savingsLabel,
  ctaHref,
  ctaText,
  secondaryCtaHref,
  secondaryCtaText,
}: HeroSlotProps & { variant?: "retail" }) {
  const retail = variant === "retail";
  return (
    <section
      data-slot={retail ? "hero" : undefined}
      data-testid="home-hero"
      className="relative isolate overflow-hidden bg-gradient-to-r from-surface-sunken via-surface-sunken to-surface-selected text-fg-default"
    >
      {retail && <HeroWaves />}
      <div className="relative mx-auto grid max-w-page items-center gap-4 px-4 py-5 sm:px-8 md:grid-cols-2 lg:gap-10 lg:px-16 lg:py-4 xl:px-20 xl:py-6">
        <div className="min-w-0">
          {badge && (
            <span className="inline-flex rounded-pill bg-brand-accent/10 px-3 py-1 text-3xs font-bold uppercase tracking-wider text-fg-link">
              {badge}
            </span>
          )}
          <h1
            className={cn(
              "mt-2 text-balance break-words font-display font-bold tracking-heading",
              title && title.length > 60
                ? "text-2xl leading-tight md:text-3xl md:leading-tight"
                : "text-4xl leading-none lg:text-5xl lg:leading-none xl:text-6xl xl:leading-none",
            )}
          >
            {title}
          </h1>
          {subtitle && (
            <p className="mt-3 line-clamp-3 max-w-lg break-words text-sm font-medium text-fg-muted lg:text-base">
              {subtitle}
            </p>
          )}
          {price && (
            <p className="mt-2 flex flex-wrap items-baseline gap-x-3">
              <Money
                as="data"
                className="text-xl font-bold tracking-tight"
                amountInCents={price.amountInCents}
                currency={price.currency}
                locale={price.locale}
              />
              {price.compareAtInCents != null && (
                <s className="text-sm text-fg-muted">
                  <Money
                    amountInCents={price.compareAtInCents}
                    currency={price.currency}
                    locale={price.locale}
                  />
                </s>
              )}
            </p>
          )}
          <div className="mt-4 flex flex-wrap gap-2 sm:gap-3">
            {ctaHref && ctaText && (
              <Button
                asChild
                variant={retail ? "accent" : "primary"}
                size="lg"
                className="px-3 text-xs font-semibold shadow-sm sm:px-5 sm:text-sm"
              >
                <Link href={ctaHref}>
                  {ctaText} <span aria-hidden="true">→</span>
                </Link>
              </Button>
            )}
            {secondaryCtaHref && secondaryCtaText && (
              <Button
                asChild
                variant="outline"
                size="lg"
                className="bg-surface-card px-3 text-xs font-semibold shadow-xs sm:px-5 sm:text-sm"
              >
                <Link href={secondaryCtaHref}>{secondaryCtaText}</Link>
              </Button>
            )}
          </div>
        </div>
        {(price || image) && (
          <div className="flex h-52 min-w-0 flex-col gap-2 md:h-64 lg:h-72 xl:h-80">
            <div className="relative min-h-0 w-full flex-1 drop-shadow-xl">
              <ProductPhoto
                src={image?.src}
                alt={image?.alt ?? ""}
                preload
                sizes="(min-width: 1440px) 600px, (min-width: 768px) 44vw, 90vw"
              />
            </div>
            {savingsLabel && (
              <span className="inline-flex max-w-full shrink-0 items-center gap-2 self-end rounded-control bg-surface-card px-3 py-2 text-xs font-bold text-fg-default shadow-sm">
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  className="h-icon-md w-icon-md text-brand-accent"
                  fill="currentColor"
                >
                  <path
                    fillRule="evenodd"
                    d="M3 2h8a3 3 0 0 1 2.12.88l8 8a3 3 0 0 1 0 4.24l-6 6a3 3 0 0 1-4.24 0l-8-8A3 3 0 0 1 2 11V3a1 1 0 0 1 1-1ZM7 5.5A1.5 1.5 0 1 0 7 8.5 1.5 1.5 0 0 0 7 5.5Z"
                  />
                </svg>
                {savingsLabel}
              </span>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
