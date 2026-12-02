"use client";

import { useTranslations } from "next-intl";
import { storeConfig } from "@/config/store.config";

export function PromoBar() {
  const t = useTranslations("Navigation");
  if (!storeConfig.features.enablePromoBar) return null;

  return (
    <div className="bg-zinc-900 px-4 py-2 text-center text-xs font-medium text-white">
      <p>{t("promoBar")}</p>
    </div>
  );
}
