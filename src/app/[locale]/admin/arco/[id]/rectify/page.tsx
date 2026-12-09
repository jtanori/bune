import { notFound, redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { getTranslations } from "next-intl/server";
import { db } from "@/infrastructure/db/client";
import { privacyRequests } from "@/infrastructure/db/schema";
import { getCurrentUser } from "@/modules/auth/service";
import { can } from "@/modules/auth/permissions";
import { isActivePrivacyRequestStatus } from "@/modules/privacy/requests";
import { applyRectificationAction } from "@/app/actions/privacy";
import { AdminTemplate } from "@/components/surfaces/admin/admin-template";
import { AdminFormSection } from "@/components/surfaces/admin/admin-form-section";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field } from "@/components/ui/field";
import { NativeHiddenInput } from "@/components/ui/hidden-input";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { rectificationErrorMessage } from "../../privacy-labels";

export const dynamic = "force-dynamic";

interface RectifyPageProps {
  params: Promise<{ locale: string; id: string }>;
  searchParams: Promise<{ error?: string }>;
}

export default async function AdminRectifyPage({ params, searchParams }: RectifyPageProps) {
  const { locale, id } = await params;
  const { error } = await searchParams;
  const actor = await getCurrentUser();
  if (!actor || !can(actor.role, "privacy:manage")) redirect(`/${locale}/admin`);

  const [request] = await db
    .select()
    .from(privacyRequests)
    .where(eq(privacyRequests.id, id))
    .limit(1);
  if (!request) notFound();
  if (request.type !== "rectification" || !isActivePrivacyRequestStatus(request.status)) {
    redirect(`/${locale}/admin/arco`);
  }

  const t = await getTranslations({ locale, namespace: "Admin" });
  const alert = rectificationErrorMessage(error, t);

  return (
    <AdminTemplate
      title={t("privacyRectifyTitle")}
      description={t("privacyRectifySubtitle")}
      data-testid="admin-arco-rectify"
      breadcrumbs={[
        { label: t("privacy"), href: `/${locale}/admin/arco` },
        { label: t("privacyRectifyTitle") },
      ]}
    >
      {alert && (
        <Alert tone="danger" live="assertive" data-testid="rectify-error">
          {alert}
        </Alert>
      )}

      {request.rectifiedAt && (
        <AdminFormSection title={t("privacyRectificationRecorded")}>
          <dl className="grid gap-2 text-sm text-fg-muted sm:grid-cols-3">
            <div>
              <dt className="font-semibold text-fg-default">{t("privacyRectificationTarget")}</dt>
              <dd>
                {request.rectificationTargetType} {request.rectificationTargetId}
              </dd>
            </div>
            <div>
              <dt className="font-semibold text-fg-default">{t("privacyRectificationFields")}</dt>
              <dd>{(request.rectificationFields ?? []).join(", ") || "—"}</dd>
            </div>
            <div>
              <dt className="font-semibold text-fg-default">{t("privacyRectificationAt")}</dt>
              <dd>{request.rectifiedAt.toISOString().slice(0, 16).replace("T", " ")} UTC</dd>
            </div>
          </dl>
        </AdminFormSection>
      )}

      {request.rectifiedAt ? (
        <Alert tone="info" data-testid="rectify-already">
          {t("privacyRectifyAlready")}
        </Alert>
      ) : (
        <>
          <AdminFormSection title={t("privacyRectifyOrder")}>
            <form
              action={applyRectificationAction}
              className="flex flex-col gap-3"
              data-testid="rectify-order-form"
            >
              <NativeHiddenInput name="locale" value={locale} />
              <NativeHiddenInput name="id" value={request.id} />
              <NativeHiddenInput name="targetType" value="order" />
              <Field label={t("privacyOrderNumber")} required>
                <Input name="orderNumber" required maxLength={100} />
              </Field>
              <Field label={t("privacyGuestEmail")} hint={t("privacyGuestEmailHint")}>
                <Input name="guestEmail" type="email" maxLength={255} />
              </Field>
              <Field label={t("privacyAddressType")}>
                <Select name="addressType" defaultValue="shipping">
                  <option value="shipping">{t("privacyAddressShipping")}</option>
                  <option value="billing">{t("privacyAddressBilling")}</option>
                </Select>
              </Field>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label={t("privacyAddressFullName")}>
                  <Input name="fullName" maxLength={255} />
                </Field>
                <Field label={t("privacyAddressLine1")}>
                  <Input name="line1" maxLength={255} />
                </Field>
                <Field label={t("privacyAddressLine2")}>
                  <Input name="line2" maxLength={255} />
                </Field>
                <div className="flex items-center gap-2">
                  <Checkbox id="clearLine2" name="clearLine2" />
                  <label htmlFor="clearLine2" className="text-sm text-fg-default">
                    {t("privacyClearLine2")}
                  </label>
                </div>
                <Field label={t("privacyAddressCity")}>
                  <Input name="city" maxLength={100} />
                </Field>
                <Field label={t("privacyAddressState")}>
                  <Input name="state" maxLength={100} />
                </Field>
                <Field label={t("privacyAddressPostalCode")}>
                  <Input name="postalCode" maxLength={20} />
                </Field>
                <Field label={t("privacyAddressCountry")}>
                  <Input name="country" maxLength={2} />
                </Field>
              </div>
              <div>
                <Button type="submit" size="sm">
                  {t("privacyApplyCorrection")}
                </Button>
              </div>
            </form>
          </AdminFormSection>

          <AdminFormSection title={t("privacyRectifyBooking")}>
            <form
              action={applyRectificationAction}
              className="flex flex-col gap-3"
              data-testid="rectify-booking-form"
            >
              <NativeHiddenInput name="locale" value={locale} />
              <NativeHiddenInput name="id" value={request.id} />
              <NativeHiddenInput name="targetType" value="booking" />
              <Field label={t("privacyBookingNumber")} required>
                <Input name="bookingNumber" required maxLength={100} />
              </Field>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label={t("privacyCustomerName")}>
                  <Input name="customerName" maxLength={255} />
                </Field>
                <Field label={t("privacyCustomerEmail")}>
                  <Input name="customerEmail" type="email" maxLength={255} />
                </Field>
              </div>
              <div>
                <Button type="submit" size="sm">
                  {t("privacyApplyCorrection")}
                </Button>
              </div>
            </form>
          </AdminFormSection>
        </>
      )}
    </AdminTemplate>
  );
}
