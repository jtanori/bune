import { ThemeProvider } from "@/themes/theme-provider";
import { activateThemePacks, getActiveThemePreset } from "@/themes/activate";
import type { Metadata } from "next";
import { NextIntlClientProvider } from "next-intl";
import { getMessages } from "next-intl/server";
import { notFound } from "next/navigation";
import { routing } from "@/i18n/routing";
import { CartProvider } from "@/providers/cart-provider";
import { CookieConsentProvider } from "@/providers/cookie-consent-provider";
import { Header } from "@/components/layout/header";
import { Footer } from "@/components/layout/footer";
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

  return (
    <html lang={locale} className="h-full bg-white text-zinc-900 antialiased">
      <body className="flex min-h-full flex-col font-sans">
        <NextIntlClientProvider messages={messages}>
          <ThemeProvider defaultThemeId={activeTheme?.id ?? "minimal-mono"} preset={activeTheme}>
          <CookieConsentProvider>
            <CartProvider>
              <Header user={user} />
              <main className="flex-1">{children}</main>
              <Footer />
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
