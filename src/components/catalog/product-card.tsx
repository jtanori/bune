import Link from "next/link";
import { useTranslations } from "next-intl";
import { useParams } from "next/navigation";
import { formatMoney } from "@/modules/pricing/calculator";
import { CurrencyCode } from "@/modules/pricing/types";

interface ProductCardProps {
  product: {
    id: string;
    title: string;
    slug: string;
    description: string;
    variants: {
      id: string;
      priceInCents: number;
      currency: string;
      inventory: { availableStock: number }[];
    }[];
  };
}

export function ProductCard({ product }: ProductCardProps) {
  const t = useTranslations("Catalog");
  const params = useParams();
  const locale = (params?.locale as string) || "en";
  const defaultVariant = product.variants[0];
  const availableStock = defaultVariant?.inventory[0]?.availableStock || 0;

  return (
    <div className="group relative">
      <div className="aspect-h-1 aspect-w-1 w-full overflow-hidden rounded-md bg-surface-selected lg:aspect-none group-hover:opacity-75 lg:h-80">
        <div className="h-full w-full bg-surface-muted object-cover object-center lg:h-full lg:w-full" />
      </div>
      <div className="mt-4 flex justify-between">
        <div>
          <h3 className="text-sm text-fg-default">
            <Link href={`/${locale}/products/${product.slug}`}>
              <span aria-hidden="true" className="absolute inset-0" />
              {product.title}
            </Link>
          </h3>
          <p className="mt-1 text-sm text-fg-muted">{product.description}</p>
        </div>
        <p className="text-sm font-medium text-fg-default">
          {defaultVariant
            ? formatMoney(
                defaultVariant.priceInCents,
                defaultVariant.currency as CurrencyCode,
                locale,
              )
            : ""}
        </p>
      </div>
      <div className="mt-2">
        {availableStock > 0 ? (
          <span className="inline-flex items-center rounded-full bg-status-success-bg px-2 py-1 text-xs font-medium text-status-success-fg ring-1 ring-inset ring-status-success/20">
            {t("inStock", { count: availableStock })}
          </span>
        ) : (
          <span className="inline-flex items-center rounded-full bg-status-error-bg px-2 py-1 text-xs font-medium text-status-error-fg ring-1 ring-inset ring-status-error/10">
            {t("outOfStock")}
          </span>
        )}
      </div>
    </div>
  );
}
