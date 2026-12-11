import { getTranslations } from "next-intl/server";
import { getCurrentUser } from "@/modules/auth/service";
import { collaboratorService } from "@/modules/collaborators/service";
import { saveCollaboratorProfileAction } from "@/app/actions/portal";
import { AdminTemplate } from "@/components/surfaces/admin/admin-template";
import { AdminFormSection } from "@/components/surfaces/admin/admin-form-section";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

export default async function CollaboratorProfilePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const user = await getCurrentUser();
  const t = await getTranslations({ locale, namespace: "Collaborator" });

  if (!user) return null;
  const profile = await collaboratorService.ensureCollaboratorProfile(user.id);

  return (
    <AdminTemplate title={t("myProfile")}>
      <AdminFormSection>
        <form action={saveCollaboratorProfileAction} className="flex max-w-prose flex-col gap-4">
          <input type="hidden" name="timezone" value={profile.timezone} />
          <div className="flex flex-col gap-1">
            <div className="flex items-center gap-2">
              <Checkbox
                id="is-accepting-bookings"
                name="isAcceptingBookings"
                defaultChecked={profile.isAcceptingBookings}
              />
              <Label htmlFor="is-accepting-bookings">{t("acceptingBookings")}</Label>
            </div>
            <p className="text-xs text-fg-muted">{t("acceptingBookingsHelp")}</p>
          </div>
          <Field label={t("displayName")} required>
            <Input type="text" name="displayName" defaultValue={profile.displayName} required />
          </Field>
          <Field label={t("bio")}>
            <Textarea name="bio" rows={4} defaultValue={profile.bio ?? ""} />
          </Field>
          <div>
            <Button
              type="submit"
              variant="primary"
              size="sm"
              name="isAcceptingBookingsPresent"
              value="1"
            >
              {t("saveProfile")}
            </Button>
          </div>
        </form>
      </AdminFormSection>
    </AdminTemplate>
  );
}
