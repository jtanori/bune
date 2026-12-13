import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { featureFlags } from "@/config/features";

/** Shipping has no standalone currency. Link to the actual policy instead of quoting a guess. */
export function PromoBar() {
  const t = useTranslations("Navigation");
  const locale = useLocale();
  if (!featureFlags.enablePromoBar) return null;
  return (
    <div className="flex justify-center bg-surface-inverse px-4 text-center text-3xs font-semibold text-fg-inverse sm:text-2xs">
      <Link
        className="inline-flex items-center gap-2 py-1 hover:underline focus-visible:outline-fg-inverse"
        href={`/${locale}/shipping`}
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          className="h-4 w-4 shrink-0"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinejoin="round"
        >
          <path d="M2 6h13v11H8m-4 0H2V6m13 3h4l3 5v3h-2m-4 0h-1M8 17a2 2 0 1 1-4 0 2 2 0 0 1 4 0Zm12 0a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z" />
        </svg>
        {t("promoBar")} <span aria-hidden="true">→</span>
      </Link>
    </div>
  );
}
