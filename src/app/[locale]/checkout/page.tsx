import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { cartService } from "@/modules/cart/service";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { cardVariants } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Money } from "@/components/ui/money";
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

  const cart = sessionId
    ? await cartService.getCart(await cartService.getOrCreateGuestCart(sessionId))
    : null;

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
      (error: unknown) => ({ error }) as const,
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
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-8 sm:px-6 sm:py-12">
      <h1 className="text-2xl font-bold tracking-heading sm:text-3xl">{t("title")}</h1>
      {paymentError && (
        <Alert
          live="assertive"
          data-testid="payment-error"
          data-code={paymentError}
          tone={paymentError === "payment_failed" ? "danger" : "warning"}
        >
          {t(CHECKOUT_FAILURE_TRANSLATION_KEYS[paymentError])}
        </Alert>
      )}
      {(consent === "consent_required" || consent === "legal_unavailable") && (
        <Alert live="assertive" data-testid="consent-error" tone="danger">
          {consent === "consent_required" ? t("consentRequired") : t("legalUnavailable")}
        </Alert>
      )}

      <form action={handleCheckout} className={cardVariants({ className: "space-y-6 sm:p-8" })}>
        <div className="space-y-4">
          <h2 className="border-b border-border-subtle pb-2 text-lg font-bold">{t("contact")}</h2>
          <Field label={t("email")} required>
            <Input type="email" name="email" autoComplete="email" />
          </Field>
        </div>
        <div className="space-y-4">
          <h2 className="border-b border-border-subtle pb-2 text-lg font-bold">{t("shipping")}</h2>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <Field className="md:col-span-2" label={t("fullName")} required>
              <Input name="fullName" autoComplete="shipping name" />
            </Field>
            <Field className="md:col-span-2" label={t("addressLine1")} required>
              <Input name="line1" autoComplete="shipping address-line1" />
            </Field>
            <Field label={t("city")} required>
              <Input name="city" autoComplete="shipping address-level2" />
            </Field>
            <Field label={t("state")} required>
              <Input name="state" autoComplete="shipping address-level1" />
            </Field>
            <Field label={t("postalCode")} required>
              <Input name="postalCode" autoComplete="shipping postal-code" />
            </Field>
            <Field label={t("country")} required>
              <Input
                name="country"
                autoComplete="shipping country"
                maxLength={2}
                className="uppercase"
              />
            </Field>
          </div>
        </div>

        <LegalConsent
          locale={locale}
          termsLabel={t("acceptTerms")}
          privacyLabel={t("acceptPrivacy")}
          termsLinkLabel={t("readTerms")}
          privacyLinkLabel={t("readPrivacy")}
          demoNotice={legal.mode === "demo" ? t("demoConsent") : undefined}
        />

        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-border-subtle pt-6">
          <div>
            <div className="text-sm text-fg-muted">{t("orderSubtotal")}</div>
            <Money
              as="data"
              amountInCents={cart.subtotalInCents}
              currency={cart.currency}
              locale={locale}
              className="text-2xl font-bold"
            />
          </div>
          <Button type="submit" size="lg" className="w-full sm:w-auto">
            {t("placeOrder")}
          </Button>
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
          title: item.variantName
            ? `${item.productTitle} — ${item.variantName}`
            : item.productTitle,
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
