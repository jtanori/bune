import Link from "next/link";
import { brandConfig } from "@/config/brand";
import { cn } from "@/lib/cn";

interface BrandLogoProps {
  locale: string;
  className?: string;
  inverse?: boolean;
}

/** A single accessible name for the shared wordmark and its decorative initial. */
export function BrandLogo({ locale, className, inverse = false }: BrandLogoProps) {
  return (
    <Link
      href={`/${locale}`}
      className={cn(
        "inline-flex items-center gap-1.5 font-bold leading-none tracking-heading",
        inverse ? "text-fg-inverse" : "text-fg-default",
        className,
      )}
    >
      <svg
        viewBox="0 0 36 32"
        aria-hidden="true"
        className={cn("h-7 w-8 shrink-0", !inverse && "text-brand-accent")}
        fill="currentColor"
      >
        <path
          fillRule="evenodd"
          d="M10 2h15c7 0 10 3.5 8 9-1 2.8-3 4.2-5.7 5.1 3 1.2 4.1 3.4 3 6.6-1.6 5-5.6 7.3-13.1 7.3H2l7.5-9.5-9 2L16 11.7 12.4 18l8.1-1.6L13 24h5.8c2.4 0 3.8-.8 4.3-2.3.6-1.8-.5-2.8-2.6-2.8h-1.1l5.3-5.2-7.2 1.4 1.7-2.6h2.5c2.2 0 3.6-.8 4.1-2.3.4-1.5-.6-2.3-2.8-2.3h-5L5.3 16Z"
        />
      </svg>
      <span className="text-lg font-bold tracking-heading sm:text-xl">{brandConfig.name}</span>
    </Link>
  );
}
