import { cookies } from "next/headers";
import { ThemeProvider } from "@/themes/theme-provider";
import { activateThemePacks, getActiveThemePreset } from "@/themes/activate";
import { resolveThemeSettings, THEME_COOKIE_NAMES } from "@/lib/theme-cookie";
import { StoreSlot } from "@/themes/slot-registry";
import { getLegalBundle, getLegalIdentity } from "@/config/legal";
import { brandConfig } from "@/config/brand";
import { navigationConfig } from "@/config/navigation";
import type { NavbarSlotProps, FooterSlotProps } from "@/themes/slot-contracts";
import type { Metadata } from "next";
import { NextIntlClientProvider } from "next-intl";
import { getMessages, getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { routing } from "@/i18n/routing";
import { CartProvider } from "@/providers/cart-provider";
import { CookieConsentProvider } from "@/providers/cookie-consent-provider";
import { Header } from "@/components/layout/header";
import { OfflineNotice } from "@/components/layout/offline-notice";
import { Footer } from "@/components/layout/footer";
import { PromoBar } from "@/components/layout/promo-bar";
import { StatutoryIdentity } from "@/components/compliance/statutory-identity";
import { statutoryIdentityState } from "@/modules/compliance/identity";
import { CartDrawer } from "@/components/cart/CartDrawer";
import { CookieBanner } from "@/components/consent/cookie-banner";
import { CookiePreferencesModal } from "@/components/consent/preferences-modal";
import { getCurrentUser } from "@/modules/auth/service";
import { createLogger } from "@/infrastructure/logging/logger";

const logger = createLogger("theme");

export const metadata: Metadata = {
  title: "Commerce Starter",
  description: "Production-ready modular e-commerce starter",
};

interface RootLayoutProps {
  children: React.ReactNode;
  params: Promise<{
    locale: string;
  }>;
}

export default async function RootLayout({ children, params }: RootLayoutProps) {
  const { locale } = await params;

  if (!routing.locales.includes(locale as any)) {
    notFound();
  }

  activateThemePacks();
  const activeTheme = getActiveThemePreset();
  const cookieStore = await cookies();
  const themeSettings = resolveThemeSettings(
    {
      theme: cookieStore.get(THEME_COOKIE_NAMES.theme)?.value,
      mode: cookieStore.get(THEME_COOKIE_NAMES.mode)?.value,
      density: cookieStore.get(THEME_COOKIE_NAMES.density)?.value,
    },
    activeTheme?.id ?? "minimal-mono",
  );
  const invalidThemeSettings = Object.entries(themeSettings.invalid)
    .filter(([, invalid]) => invalid)
    .map(([setting]) => setting);
  if (invalidThemeSettings.length > 0) {
    logger.warn("Invalid theme cookie/config value; using safe defaults", {
      settings: invalidThemeSettings,
    });
  }

  const messages = await getMessages();
  const user = await getCurrentUser();
  const legalIdentity = await getLegalIdentity(locale);
  const legalBundle = await getLegalBundle(locale);
  const statutory = statutoryIdentityState(legalBundle);
  const tLegal = await getTranslations({ locale, namespace: "Legal" });

  const HeaderFallback = (_props: NavbarSlotProps) => <Header user={user} />;
  const FooterFallback = (_props: FooterSlotProps) => <Footer legalIdentity={legalIdentity} />;

  return (
    <html
      lang={locale}
      data-theme={themeSettings.themeId}
      data-mode={themeSettings.mode}
      data-density={themeSettings.density}
      className="h-full antialiased"
    >
      <body className="flex min-h-full flex-col bg-surface-page text-fg-default font-sans">
        <NextIntlClientProvider messages={messages}>
          <ThemeProvider
            defaultThemeId={themeSettings.themeId}
            defaultMode={themeSettings.mode}
            defaultDensity={themeSettings.density}
          >
            <CookieConsentProvider>
              <CartProvider>
                <StoreSlot name="PromoBar" fallback={PromoBar} slotProps={{}} />
                <StoreSlot
                  name="Header"
                  fallback={HeaderFallback}
                  slotProps={{
                    brandName: brandConfig.name,
                    cartCount: 0,
                    currentLocale: locale,
                  }}
                />
                {/* Connection state is a shell concern: it must appear on every
                    route, and no route should have to remember it (state 5). */}
                <OfflineNotice />
                <main className="flex-1">{children}</main>
                <StoreSlot
                  name="Footer"
                  fallback={FooterFallback}
                  slotProps={{
                    brandName: brandConfig.name,
                    currentYear: new Date().getFullYear(),
                    policyLinks: navigationConfig.footerLegalLinks,
                    legalIdentity,
                  }}
                />
                {statutory.visible && (
                  <StatutoryIdentity
                    identity={statutory.unavailable ? statutory.identity : legalIdentity}
                    label={statutory.unavailable ? tLegal("identityUnavailableTitle") : tLegal("statutoryIdentity")}
                    pending={tLegal("identityPending")}
                    unavailableNotice={statutory.unavailable ? tLegal("identityUnavailable") : undefined}
                  />
                )}
                <StoreSlot name="CartDrawer" fallback={CartDrawer} slotProps={{}} />
                <CookieBanner />
                <CookiePreferencesModal />
              </CartProvider>
            </CookieConsentProvider>
          </ThemeProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
