import { brandConfig, type BrandConfig } from "./brand";
import { featureFlags, type FeatureFlags } from "./features";
import {
  navigationConfig,
  type FooterNavigationLink,
  type NavigationConfig,
} from "./navigation";
import { storePolicy } from "./policy";
import { activeThemeConfig } from "./theme";

/**
 * Backwards-compatible aggregate for downstream templates.
 *
 * New code should import the focused modules directly:
 * `@/config/brand`, `@/config/policy`, `@/config/features`,
 * `@/config/navigation`, and `@/config/theme`.
 */
export interface StoreConfig {
  brand: BrandConfig;
  merch: {
    freeShippingThresholdInCents: number;
    returnWindowDays: number;
    supportedPaymentBadges: string[];
  };
  inventory: {
    lowStockThreshold: number;
  };
  features: FeatureFlags;
  navigation: NavigationConfig;
}

export const storeConfig: StoreConfig = {
  brand: brandConfig,
  merch: {
    freeShippingThresholdInCents: storePolicy.shipping.freeThresholdInCents,
    returnWindowDays: storePolicy.returns.windowDays,
    supportedPaymentBadges: storePolicy.payments.supportedBadges,
  },
  inventory: {
    lowStockThreshold: storePolicy.inventory.lowStockThreshold,
  },
  features: featureFlags,
  navigation: navigationConfig,
};

export { activeThemeConfig, brandConfig, featureFlags, navigationConfig, storePolicy };
export type { BrandConfig, FeatureFlags, FooterNavigationLink, NavigationConfig };
