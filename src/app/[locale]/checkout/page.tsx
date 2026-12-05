import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { cartService } from "@/modules/cart/service";
import { formatMoney } from "@/modules/pricing/calculator";
import { CurrencyCode } from "@/modules/pricing/types";
import { checkoutAction } from "@/app/actions/commerce";
import {
  CHECKOUT_FAILURE_TRANSLATION_KEYS,
  planCheckoutNavigation,
  type CheckoutPaymentErrorCode,
} from "@/modules/payments/checkout";
import { CommerceScreen } from "@/themes/screen-registry";
import { LegalConsent } from "@/components/consent/legal-consent";
import { LegalConsentError } from "@/modules/compliance/consent";
import { getLegalBundle } from "@/config/legal";
import { toCheckoutScreenProps } from "@/themes/screen-props";

export const dynamic = "force-dynamic";

/** `?payment=` values the page renders a banner for (allowlist — anything else is ignored). */
const PAYMENT_ERROR_CODES: readonly CheckoutPaymentErrorCode[] = [
  "payment_not_configured",
  "payment_failed",
  "payment_pending",
];

interface CheckoutPageProps {
  searchParams: Promise<{ payment?: string; consent?: string }>;
}

export default async function CheckoutPage({ searchParams }: CheckoutPageProps) {
  const t = await getTranslations("Checkout");
  const locale = await getLocale();
  const cookieStore = await cookies();
  const sessionId = cookieStore.get("commerce_guest_session")?.value;

  const cart = sessionId ? await cartService.getCart(await cartService.getOrCreateGuestCart(sessionId)) : null;

  if (!cart || cart.items.length === 0) {
    redirect(`/${locale}/cart`);
  }

  const { payment, consent } = await searchParams;
  const legal = await getLegalBundle(locale);
  const paymentError = PAYMENT_ERROR_CODES.includes(payment as CheckoutPaymentErrorCode)
    ? (payment as CheckoutPaymentErrorCode)
    : null;

  async function handleCheckout(formData: FormData) {
    "use server";
    // Capture both outcomes instead of try/catch: `redirect()` throws a control-
    // flow error that must never be mistaken for a checkout failure, and the
    // decision itself lives in the pure, unit-tested planner.
    const outcome = await checkoutAction(formData).then(
      (result) => ({ result }) as const,
      (error: unknown) => ({ error }) as const
    );
    if ("error" in outcome && outcome.error instanceof LegalConsentError) {
      redirect(`/${locale}/checkout?consent=${outcome.error.code}`);
    }
    const plan = planCheckoutNavigation(outcome);
    switch (plan.kind) {
      case "provider_redirect":
        redirect(plan.url);
        break;
      case "order_confirmation": {
        const query = new URLSearchParams();
        if (plan.placed) query.set("placed", "1");
        if (plan.notice) query.set("payment", plan.notice);
        const suffix = query.toString();
        redirect(suffix ? `/orders/${plan.orderNumber}?${suffix}` : `/orders/${plan.orderNumber}`);
        break;
      }
      case "payment_error":
        redirect(`/checkout?payment=${plan.code}`);
        break;
      case "rethrow":
        throw plan.error;
    }
  }

  const content = (
    <div className="max-w-3xl mx-auto space-y-8">
      <h1 className="text-3xl font-extrabold text-slate-900">{t("title")}</h1>

      {paymentError && (
        <div
          role="alert"
          data-testid="payment-error"
          data-code={paymentError}
          className={
            paymentError === "payment_failed"
              ? "rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700"
              : "rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-800"
          }
        >
          {t(CHECKOUT_FAILURE_TRANSLATION_KEYS[paymentError])}
        </div>
      )}

      {(consent === "consent_required" || consent === "legal_unavailable") && <p role="alert" data-testid="consent-error" className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">{consent === "consent_required" ? t("consentRequired") : t("legalUnavailable")}</p>}

      <form action={handleCheckout} className="bg-white border border-slate-200 rounded-2xl p-8 shadow-sm space-y-6">
        <div className="space-y-4">
          <h2 className="text-lg font-bold text-slate-900 border-b pb-2">{t("contact")}</h2>
          <div>
            <label className="block text-sm font-medium text-slate-700">{t("email")}</label>
            <input
              type="email"
              name="email"
              required
              defaultValue="customer@example.com"
              className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
            />
          </div>
        </div>

        <div className="space-y-4">
          <h2 className="text-lg font-bold text-slate-900 border-b pb-2">{t("shipping")}</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="md:col-span-2">
              <label className="block text-sm font-medium text-slate-700">{t("fullName")}</label>
              <input
                type="text"
                name="fullName"
                required
                defaultValue="Jane Doe"
                className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-sm font-medium text-slate-700">{t("addressLine1")}</label>
              <input
                type="text"
                name="line1"
                required
                defaultValue="123 Commerce Way"
                className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700">{t("city")}</label>
              <input
                type="text"
                name="city"
                required
                defaultValue="Mexico City"
                className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700">{t("state")}</label>
              <input
                type="text"
                name="state"
                required
                defaultValue="CDMX"
                className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700">{t("postalCode")}</label>
              <input
                type="text"
                name="postalCode"
                required
                defaultValue="06600"
                className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700">{t("country")}</label>
              <input
                type="text"
                name="country"
                required
                defaultValue="MX"
                maxLength={2}
                className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-lg text-sm uppercase"
              />
            </div>
          </div>
        </div>

        <LegalConsent locale={locale} termsLabel={t("acceptTerms")} privacyLabel={t("acceptPrivacy")} termsLinkLabel={t("readTerms")} privacyLinkLabel={t("readPrivacy")} demoNotice={legal.mode === "demo" ? t("demoConsent") : undefined} />

        <div className="pt-6 border-t border-slate-200 flex items-center justify-between">
          <div>
            <div className="text-sm text-slate-500">{t("orderSubtotal")}</div>
            <div className="text-2xl font-extrabold text-slate-900">
              {formatMoney(cart.subtotalInCents, cart.currency as CurrencyCode)}
            </div>
          </div>

          <button
            type="submit"
            className="px-8 py-3 text-base font-semibold rounded-xl bg-sky-600 text-white hover:bg-sky-700 transition"
          >
            {t("placeOrder")}
          </button>
        </div>
      </form>
    </div>
  );

  return (
    <CommerceScreen
      name="CheckoutScreen"
      props={toCheckoutScreenProps({
        locale,
        items: cart.items.map((item) => ({
          variantId: item.variantId,
          title: item.variantName ? `${item.productTitle} — ${item.variantName}` : item.productTitle,
          quantity: item.quantity,
          // Effective unit price: base + server-computed customization deltas
          // (ISS-115), so line totals agree with the delta-inclusive subtotal.
          priceInCents: item.unitPriceInCents + item.optionsDeltaInCents,
        })),
        subtotalInCents: cart.subtotalInCents,
        currency: cart.currency,
      })}
      fallback={content}
    />
  );
}

