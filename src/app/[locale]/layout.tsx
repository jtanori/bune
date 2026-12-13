import { cookies, headers } from "next/headers";
import { ThemeProvider } from "@/themes/theme-provider";
import { resolveStorefrontTheme } from "@/themes/activate";
import { THEME_COOKIE_NAMES } from "@/lib/theme-cookie";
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
import { resolveLegalIdentity, statutoryIdentityState } from "@/modules/compliance/identity";
import { CartDrawer } from "@/components/cart/CartDrawer";
import { CookieBanner } from "@/components/consent/cookie-banner";
import { CookiePreferencesModal } from "@/components/consent/preferences-modal";
import { getCurrentUser } from "@/modules/auth/service";
import { createLogger } from "@/infrastructure/logging/logger";

const logger = createLogger("theme");

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Navigation");
  return { title: brandConfig.name, description: t("footerTagline") };
}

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

  const cookieStore = await cookies();
  const themeSettings = resolveStorefrontTheme({
    theme: cookieStore.get(THEME_COOKIE_NAMES.theme)?.value,
    mode: cookieStore.get(THEME_COOKIE_NAMES.mode)?.value,
    density: cookieStore.get(THEME_COOKIE_NAMES.density)?.value,
  });
  const invalidThemeSettings = Object.entries(themeSettings.invalid)
    .filter(([, invalid]) => invalid)
    .map(([setting]) => setting);
  if (invalidThemeSettings.length > 0) {
    logger.warn("Invalid theme cookie/config value; using safe defaults", {
      settings: invalidThemeSettings,
    });
  }

  const messages = await getMessages();

  // The status page must render while the database does not (ISS-164). Every
  // read below goes to the database, and with the pool unable to acquire a
  // connection each one waits out the 10s `connect_timeout` in turn — measured
  // as 10.2s for `/en/status` with the database frozen, which is exactly the
  // moment the page exists for. The middleware marks this one route so the
  // layout can skip them and fall back to safe defaults.
  //
  // The cost is a signed-out header on `/status`. That is the right trade: the
  // header is cosmetic, the page is not. See ADR-043.
  const statusRoute = (await headers()).get("x-status-route") === "1";

  let user = null;
  let legalIdentity: ReturnType<typeof resolveLegalIdentity>;
  let statutory: ReturnType<typeof statutoryIdentityState>;
  if (statusRoute) {
    // The same placeholder the layout already renders when the database is
    // unreachable mid-outage (`statutoryIdentityState` marks it unavailable and
    // resolves this identity), so the status page looks like the outage page
    // instead of like a second, different failure.
    legalIdentity = resolveLegalIdentity(null, {}, "live");
    statutory = { visible: true, unavailable: true, identity: legalIdentity };
  } else {
    user = await getCurrentUser();
    legalIdentity = await getLegalIdentity(locale);
    statutory = statutoryIdentityState(await getLegalBundle(locale));
  }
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
            availableThemes={themeSettings.availableThemes}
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
                    identity={statutory.identity}
                    label={
                      statutory.unavailable
                        ? tLegal("identityUnavailableTitle")
                        : tLegal("statutoryIdentity")
                    }
                    pending={tLegal("identityPending")}
                    unavailableNotice={
                      statutory.unavailable ? tLegal("identityUnavailable") : undefined
                    }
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
