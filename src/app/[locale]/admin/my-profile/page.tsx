import { getTranslations } from "next-intl/server";
import { getCurrentUser } from "@/modules/auth/service";
import { collaboratorService } from "@/modules/collaborators/service";
import { saveCollaboratorProfileAction } from "@/app/actions/portal";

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
    <div className="max-w-2xl rounded-xl border border-zinc-200 bg-white p-6 shadow-xs">
      <h2 className="text-xl font-bold text-zinc-900">{t("myProfile")}</h2>
      <form action={saveCollaboratorProfileAction} className="mt-6 space-y-4">
        <input type="hidden" name="timezone" value={profile.timezone} />
        {profile.isAcceptingBookings && <input type="hidden" name="isAcceptingBookings" value="on" />}
        <div>
          <label className="block text-xs font-bold text-zinc-700">{t("displayName")}</label>
          <input
            type="text"
            name="displayName"
            defaultValue={profile.displayName}
            required
            className="mt-1 w-full rounded-md border border-zinc-300 px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label className="block text-xs font-bold text-zinc-700">{t("bio")}</label>
          <textarea
            name="bio"
            rows={4}
            defaultValue={profile.bio ?? ""}
            className="mt-1 w-full rounded-md border border-zinc-300 px-3 py-2 text-sm"
          />
        </div>
        <button
          type="submit"
          className="rounded-md bg-zinc-900 px-4 py-2 text-xs font-semibold text-white hover:bg-zinc-800"
        >
          {t("saveProfile")}
        </button>
      </form>
    </div>
  );
}
