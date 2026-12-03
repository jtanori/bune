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
      <div className="aspect-h-1 aspect-w-1 w-full overflow-hidden rounded-md bg-zinc-200 lg:aspect-none group-hover:opacity-75 lg:h-80">
        <div className="h-full w-full bg-zinc-100 object-cover object-center lg:h-full lg:w-full" />
      </div>
      <div className="mt-4 flex justify-between">
        <div>
          <h3 className="text-sm text-zinc-700">
            <Link href={`/${locale}/products/${product.slug}`}>
              <span aria-hidden="true" className="absolute inset-0" />
              {product.title}
            </Link>
          </h3>
          <p className="mt-1 text-sm text-zinc-500">{product.description}</p>
        </div>
        <p className="text-sm font-medium text-zinc-900">
          {defaultVariant ? formatMoney(defaultVariant.priceInCents, defaultVariant.currency as CurrencyCode, locale) : ""}
        </p>
      </div>
      <div className="mt-2">
        {availableStock > 0 ? (
          <span className="inline-flex items-center rounded-full bg-emerald-50 px-2 py-1 text-xs font-medium text-emerald-700 ring-1 ring-inset ring-emerald-600/20">
            {t("inStock", { count: availableStock })}
          </span>
        ) : (
          <span className="inline-flex items-center rounded-full bg-red-50 px-2 py-1 text-xs font-medium text-red-700 ring-1 ring-inset ring-red-600/10">
            {t("outOfStock")}
          </span>
        )}
      </div>
    </div>
  );
}
