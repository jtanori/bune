import { getTranslations } from "next-intl/server";
import { createProductAction } from "@/app/actions/admin";

interface NewProductPageProps {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ error?: string; success?: string }>;
}

export default async function NewProductPage({ params, searchParams }: NewProductPageProps) {
  const { locale } = await params;
  const { error, success } = await searchParams;
  const t = await getTranslations({ locale, namespace: "Admin" });

  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="text-2xl font-extrabold text-neutral-900">{t("newProduct")}</h1>

      {success === "created" && (
        <div className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm font-medium text-emerald-800">
          {t("productCreated")}
        </div>
      )}

      {error && (
        <div className="mt-4 rounded-lg border border-red-200 bg-red-50 p-4 text-sm font-medium text-red-800">
          Error: {error}
        </div>
      )}

      <form action={createProductAction} className="mt-6 space-y-5">
        <input type="hidden" name="locale" value={locale} />

        <div>
          <label htmlFor="productTitle" className="block text-sm font-medium text-neutral-700">
            {t("productTitle")}
          </label>
          <input
            id="productTitle"
            name="productTitle"
            type="text"
            required
            className="mt-1 block w-full rounded-lg border border-neutral-300 px-3 py-2 shadow-sm focus:border-primary-600 focus:outline-none focus:ring-2 focus:ring-primary-600"
          />
        </div>

        <div>
          <label htmlFor="productSlug" className="block text-sm font-medium text-neutral-700">
            {t("productSlug")}
          </label>
          <input
            id="productSlug"
            name="productSlug"
            type="text"
            required
            pattern="[a-z0-9-]+"
            className="mt-1 block w-full rounded-lg border border-neutral-300 px-3 py-2 shadow-sm focus:border-primary-600 focus:outline-none focus:ring-2 focus:ring-primary-600"
          />
        </div>

        <div>
          <label htmlFor="productDescription" className="block text-sm font-medium text-neutral-700">
            {t("productDescription")}
          </label>
          <textarea
            id="productDescription"
            name="productDescription"
            rows={3}
            className="mt-1 block w-full rounded-lg border border-neutral-300 px-3 py-2 shadow-sm focus:border-primary-600 focus:outline-none focus:ring-2 focus:ring-primary-600"
          />
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <label htmlFor="productVariantName" className="block text-sm font-medium text-neutral-700">
              {t("productVariantName")}
            </label>
            <input
              id="productVariantName"
              name="productVariantName"
              type="text"
              defaultValue="Default"
              className="mt-1 block w-full rounded-lg border border-neutral-300 px-3 py-2 shadow-sm focus:border-primary-600 focus:outline-none focus:ring-2 focus:ring-primary-600"
            />
          </div>
          <div>
            <label htmlFor="productSku" className="block text-sm font-medium text-neutral-700">
              {t("productSku")}
            </label>
            <input
              id="productSku"
              name="productSku"
              type="text"
              required
              className="mt-1 block w-full rounded-lg border border-neutral-300 px-3 py-2 shadow-sm focus:border-primary-600 focus:outline-none focus:ring-2 focus:ring-primary-600"
            />
          </div>
        </div>

        <div className="grid grid-cols-3 gap-4">
          <div>
            <label htmlFor="productPrice" className="block text-sm font-medium text-neutral-700">
              {t("productPrice")}
            </label>
            <input
              id="productPrice"
              name="productPrice"
              type="number"
              min="1"
              required
              defaultValue="2999"
              className="mt-1 block w-full rounded-lg border border-neutral-300 px-3 py-2 shadow-sm focus:border-primary-600 focus:outline-none focus:ring-2 focus:ring-primary-600"
            />
          </div>
          <div>
            <label htmlFor="productCurrency" className="block text-sm font-medium text-neutral-700">
              {t("productCurrency")}
            </label>
            <select
              id="productCurrency"
              name="productCurrency"
              className="mt-1 block w-full rounded-lg border border-neutral-300 px-3 py-2 shadow-sm focus:border-primary-600 focus:outline-none focus:ring-2 focus:ring-primary-600"
            >
              <option value="USD">USD</option>
              <option value="MXN">MXN</option>
            </select>
          </div>
          <div>
            <label htmlFor="productInitialStock" className="block text-sm font-medium text-neutral-700">
              {t("productInitialStock")}
            </label>
            <input
              id="productInitialStock"
              name="productInitialStock"
              type="number"
              min="0"
              defaultValue="10"
              className="mt-1 block w-full rounded-lg border border-neutral-300 px-3 py-2 shadow-sm focus:border-primary-600 focus:outline-none focus:ring-2 focus:ring-primary-600"
            />
          </div>
        </div>

        <button
          type="submit"
          className="w-full rounded-xl bg-primary-600 px-6 py-3 text-sm font-semibold text-white shadow-sm hover:bg-primary-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
        >
          {t("createProductButton")}
        </button>
      </form>
    </div>
  );
}
