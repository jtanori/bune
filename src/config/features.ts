/** Feature switches that decide whether a surface is rendered at all. */
export interface FeatureFlags {
  enablePromoBar: boolean;
  enableSearch: boolean;
  enableCookieBanner: boolean;
  enableAccountPopover: boolean;
  enableCartDrawer: boolean;
  enableNewsletter: boolean;
}

export const featureFlags: FeatureFlags = {
  enablePromoBar: true,
  enableSearch: true,
  enableCookieBanner: true,
  enableAccountPopover: true,
  enableCartDrawer: true,
  enableNewsletter: true,
};
