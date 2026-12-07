"use client";

import { useTranslations } from "next-intl";
import { storeConfig } from "@/config/store.config";

export function PromoBar() {
  const t = useTranslations("Navigation");
  if (!storeConfig.features.enablePromoBar) return null;

  return (
    <div className="bg-surface-inverse px-page-x py-2 text-center text-xs font-medium text-fg-inverse">
      <p>{t("promoBar")}</p>
    </div>
  );
}
