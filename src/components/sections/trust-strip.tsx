import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";

/** Shortcuts to real store services, not static promises about rates, providers or delivery. */
export function TrustStrip() {
  const t = useTranslations("Home");
  const locale = useLocale();
  const links = [
    {
      title: t("trust1Title"),
      description: t("trust1Desc"),
      path: "shipping",
      icon: "M2 5h12v12H7m-4 0H2V5m12 4h4l4 5v3h-2m-4 0h-2M7 17a2 2 0 1 1-4 0 2 2 0 0 1 4 0Zm13 0a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z",
    },
    {
      title: t("trust2Title"),
      description: t("trust2Desc"),
      path: "account",
      icon: "M3 7l9-5 9 5v10l-9 5-9-5V7Zm0 0 9 5 9-5m-9 5v10M7.5 4.5l9 5",
    },
    {
      title: t("trust3Title"),
      description: t("trust3Desc"),
      path: "contact",
      icon: "M3 13v-2a9 9 0 0 1 18 0v5a5 5 0 0 1-5 5h-4m-9-9h4v6H5a2 2 0 0 1-2-2v-4Zm18 0h-4v6h3",
    },
    {
      title: t("trust4Title"),
      description: t("trust4Desc"),
      path: "refunds",
      icon: "M3 4v6h6M21 20v-6h-6M3.5 10a9 9 0 0 1 17-2M20.5 14a9 9 0 0 1-17 2",
    },
  ];
  return (
    <nav aria-label={t("trustTitle")} className="border-b border-border-subtle bg-surface-card">
      <ul className="mx-auto grid max-w-page grid-cols-2 gap-y-3 px-4 py-3 sm:px-8 lg:grid-cols-4 lg:divide-x lg:divide-border-subtle lg:px-16 xl:px-20 xl:py-4">
        {links.map(({ title, description, path, icon }) => (
          <li key={path} className="flex items-center sm:justify-center">
            <Link
              href={`/${locale}/${path}`}
              className="group flex items-center gap-2 pr-1 sm:gap-3"
            >
              <svg
                aria-hidden="true"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="h-6 w-6 shrink-0 text-brand-accent sm:h-7 sm:w-7"
              >
                <path d={icon} />
              </svg>
              <span className="text-3xs text-fg-muted xl:text-xs">
                <span className="block text-2xs font-bold text-fg-default group-hover:underline sm:text-xs xl:text-sm">
                  {title}
                </span>
                {description}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
