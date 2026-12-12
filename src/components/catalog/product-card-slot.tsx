"use client";

import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { isOnSale } from "@/modules/pricing/calculator";
import type { ProductCardSlotProps } from "@/themes/slot-contracts";
import { Badge } from "@/components/ui/badge";
import { cardVariants } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";
import { Money } from "@/components/ui/money";
import { cn } from "@/lib/cn";
import { ProductPhoto } from "./product-photo";

/** A single PDP link, not a second cart controller. Options and variant choice stay on the PDP. */
export function ProductCardSlotFallback({
  placement = "catalog",
  ...props
}: ProductCardSlotProps & { placement?: "home" | "catalog" }) {
  const locale = useLocale();
  const t = useTranslations("Catalog");
  const stock = props.availableStock ?? 0;
  const hasVariant = props.hasDisplayVariant !== false;
  const sale = hasVariant && isOnSale(props.priceInCents, props.compareAtPriceInCents);
  const Title = placement === "home" ? "h3" : "h2";

  return (
    <Link
      href={`/${locale}/products/${encodeURIComponent(props.slug)}`}
      data-slot="product-card"
      className={cn(
        cardVariants({ tone: "sunken", interactive: true, padding: "none", elevation: "none" }),
        "group flex min-w-0 flex-col p-3 hover:shadow-sm sm:p-card-padding",
        placement === "home" && "sm:p-3 xl:p-card-padding",
      )}
    >
      <div className="flex flex-wrap justify-between gap-1">
        {hasVariant && (
          <Badge
            size="sm"
            tone={stock > 0 ? "success" : "danger"}
            className="border-transparent text-3xs font-semibold"
          >
            {stock > 0
              ? placement === "home"
                ? t("available")
                : t("inStock", { count: stock })
              : t("outOfStock")}
          </Badge>
        )}
        {sale && (
          <Badge
            size="sm"
            tone="info"
            data-testid="sale-badge"
            className="border-transparent text-3xs font-semibold"
          >
            {t("sale")}
          </Badge>
        )}
      </div>
      <div className="relative mt-1 aspect-[7/4] w-full transition-transform duration-base group-hover:scale-105">
        <ProductPhoto
          src={props.thumbnailUrl}
          alt={props.thumbnailAlt ?? ""}
          sizes={
            placement === "home"
              ? "(min-width: 1440px) 280px, (min-width: 1024px) 22vw, (min-width: 375px) 45vw, 90vw"
              : "(min-width: 1440px) 410px, (min-width: 1024px) 28vw, (min-width: 640px) 44vw, 90vw"
          }
        />
      </div>
      <Title className="mt-2 break-words text-sm font-bold tracking-tight text-fg-default group-hover:underline xl:text-base">
        {props.title}
      </Title>
      {placement === "catalog" && props.description && (
        <p className="mt-1 line-clamp-2 break-words text-xs text-fg-muted">{props.description}</p>
      )}
      <div className="mt-auto flex flex-wrap items-baseline gap-x-1 pt-1 sm:gap-x-2">
        {hasVariant && (
          <Money
            as="data"
            amountInCents={props.priceInCents}
            currency={props.currency}
            locale={locale}
            className="text-sm font-bold tracking-tight sm:text-base"
          />
        )}
        {sale && props.compareAtPriceInCents != null && (
          <s className="text-3xs text-fg-muted sm:text-2xs">
            <Money
              amountInCents={props.compareAtPriceInCents}
              currency={props.currency}
              locale={locale}
            />
          </s>
        )}
      </div>
      <span
        className={cn(
          buttonVariants({ variant: "primary", size: "md" }),
          "mt-3 px-2 text-xs font-semibold group-hover:bg-brand-primary-hover",
        )}
      >
        {t("viewProduct")} <span aria-hidden="true">→</span>
      </span>
    </Link>
  );
}
