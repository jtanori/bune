"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { formatMoney, isOnSale } from "@/modules/pricing/calculator";
import { CurrencyCode } from "@/modules/pricing/types";
import type { ProductCardSlotProps } from "@/themes/slot-contracts";

/**
 * Client fallback for the ProductCard slot. It only receives serializable props
 * from the server page; cart actions are intentionally not part of the contract.
 */
export function ProductCardSlotFallback(props: ProductCardSlotProps) {
  const params = useParams();
  const locale = (params?.locale as string) || "en";
  const t = useTranslations("Catalog");
  const availableStock = props.availableStock ?? 0;
  const onSale = isOnSale(props.priceInCents, props.compareAtPriceInCents);

  return (
    <Link
      href={`/${locale}/products/${props.slug}`}
      className="group flex flex-col justify-between rounded-xl border border-zinc-200 bg-white p-6 shadow-xs transition hover:border-zinc-900"
    >
      <div>
        <div className="flex aspect-4/3 w-full items-center justify-center rounded-lg bg-zinc-100 text-3xl font-bold text-zinc-400">
          {props.title.charAt(0)}
        </div>
        <div className="mt-4 flex items-start justify-between gap-2">
          <h2 className="text-base font-bold text-zinc-900 group-hover:underline">{props.title}</h2>
          <div className="shrink-0 text-right">
            {onSale && (
              <span
                data-testid="sale-badge"
                className="mb-1 inline-flex items-center rounded-full bg-rose-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-rose-700"
              >
                {t("sale")}
              </span>
            )}
            {onSale && props.compareAtPriceInCents != null && (
              <span className="block text-xs text-zinc-400 line-through">
                {formatMoney(props.compareAtPriceInCents, props.currency as CurrencyCode, locale)}
              </span>
            )}
            <span className="block text-sm font-bold text-zinc-900">
              {formatMoney(props.priceInCents, props.currency as CurrencyCode, locale)}
            </span>
          </div>
        </div>
        <p className="mt-2 text-xs text-zinc-600 line-clamp-2">{props.description}</p>
      </div>
      <div className="mt-4 pt-3 border-t border-zinc-100">
        {availableStock > 0 ? (
          <span className="inline-flex items-center rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700">
            {t("inStock", { count: availableStock })}
          </span>
        ) : (
          <span className="inline-flex items-center rounded-full bg-red-50 px-2.5 py-0.5 text-xs font-medium text-red-700">
            {t("outOfStock")}
          </span>
        )}
      </div>
    </Link>
  );
}
