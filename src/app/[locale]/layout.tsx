import { ThemeProvider } from "@/themes/theme-provider";
import { activateThemePacks, getActiveThemePreset } from "@/themes/activate";
import { StoreSlot } from "@/themes/slot-registry";
import { getLegalBundle, getLegalIdentity } from "@/config/legal";
import { storeConfig } from "@/config/store.config";
import type { NavbarSlotProps, FooterSlotProps } from "@/themes/slot-contracts";
import type { Metadata } from "next";
import { NextIntlClientProvider } from "next-intl";
import { getMessages, getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { routing } from "@/i18n/routing";
import { CartProvider } from "@/providers/cart-provider";
import { CookieConsentProvider } from "@/providers/cookie-consent-provider";
import { Header } from "@/components/layout/header";
import { Footer } from "@/components/layout/footer";
import { StatutoryIdentity } from "@/components/compliance/statutory-identity";
import { statutoryIdentityState } from "@/modules/compliance/identity";
import { CartDrawer } from "@/components/cart/CartDrawer";
import { CookieBanner } from "@/components/consent/cookie-banner";
import { CookiePreferencesModal } from "@/components/consent/preferences-modal";
import { getCurrentUser } from "@/modules/auth/service";
import "../globals.css";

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
  const messages = await getMessages();
  const user = await getCurrentUser();
  const legalIdentity = await getLegalIdentity(locale);
  const legalBundle = await getLegalBundle(locale);
  const statutory = statutoryIdentityState(legalBundle);
  const tLegal = await getTranslations({ locale, namespace: "Legal" });

  const HeaderFallback = (_props: NavbarSlotProps) => <Header user={user} />;
  const FooterFallback = (_props: FooterSlotProps) => <Footer legalIdentity={legalIdentity} />;

  return (
    <html lang={locale} className="h-full bg-white text-zinc-900 antialiased">
      <body className="flex min-h-full flex-col font-sans">
        <NextIntlClientProvider messages={messages}>
          <ThemeProvider defaultThemeId={activeTheme?.id ?? "minimal-mono"} preset={activeTheme}>
          <CookieConsentProvider>
            <CartProvider>
              <StoreSlot
                name="Header"
                fallback={HeaderFallback}
                slotProps={{
                  brandName: storeConfig.brand.name,
                  cartCount: 0,
                  currentLocale: locale,
                }}
              />
              <main className="flex-1">{children}</main>
              <StoreSlot
                name="Footer"
                fallback={FooterFallback}
                slotProps={{
                  brandName: storeConfig.brand.name,
                  currentYear: new Date().getFullYear(),
                  policyLinks: storeConfig.navigation.footerLegalLinks,
                  legalIdentity,
                }}
              />
              {statutory.visible && <StatutoryIdentity
                identity={statutory.unavailable ? statutory.identity : legalIdentity}
                label={statutory.unavailable ? tLegal("identityUnavailableTitle") : tLegal("statutoryIdentity")}
                pending={tLegal("identityPending")}
                unavailableNotice={statutory.unavailable ? tLegal("identityUnavailable") : undefined}
              />}
              <CartDrawer />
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
