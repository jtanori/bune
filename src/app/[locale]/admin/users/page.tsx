import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { db } from "@/infrastructure/db/client";
import { users } from "@/infrastructure/db/schema";
import { desc } from "drizzle-orm";
import { getCurrentUser } from "@/modules/auth/service";
import { can } from "@/modules/auth/permissions";
import { updateUserRoleAction } from "@/app/actions/portal";

export default async function AdminUsersPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const actor = await getCurrentUser();
  if (!actor || !can(actor.role, "users:manage")) {
    redirect(`/${locale}/admin`);
  }

  const t = await getTranslations({ locale, namespace: "Admin" });
  const allUsers = await db.select().from(users).orderBy(desc(users.createdAt));
  const canManageOwners = can(actor.role, "owners:manage");

  return (
    <div className="rounded-xl border border-zinc-200 bg-white p-6 shadow-xs">
      <h2 className="text-xl font-bold text-zinc-900">{t("users")}</h2>
      <p className="mt-1 text-xs text-zinc-500">{t("usersSubtitle")}</p>
      <p className="mt-2 text-xs text-zinc-500">
        Owner rows are read-only for admins. The last active owner cannot be demoted.
      </p>

      <div className="mt-6 overflow-x-auto">
        <table className="min-w-full divide-y divide-zinc-200 text-sm">
          <thead>
            <tr className="text-left text-xs font-bold uppercase text-zinc-500">
              <th className="py-3 pr-4">Email</th>
              <th className="px-4 py-3">{t("role")}</th>
              <th className="px-4 py-3">MFA</th>
              <th className="py-3 pl-4">{t("updateRole")}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100">
            {allUsers.map((u) => {
              const targetIsOwner = u.role === "owner";
              const readOnlyOwner = targetIsOwner && !canManageOwners;

              return (
                <tr key={u.id}>
                  <td className="py-3 pr-4 font-medium text-zinc-900">{u.email}</td>
                  <td className="px-4 py-3">
                    <span
                      className={
                        targetIsOwner
                          ? "rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold capitalize text-amber-900"
                          : "rounded-full bg-zinc-100 px-2.5 py-0.5 text-xs font-semibold capitalize text-zinc-800"
                      }
                    >
                      {u.role}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-xs text-zinc-500">
                    {u.mfaEnabled ? "Enabled" : "Off"}
                  </td>
                  <td className="py-3 pl-4">
                    {readOnlyOwner ? (
                      <span className="text-xs text-zinc-500">Owner — read-only</span>
                    ) : (
                      <form action={updateUserRoleAction} className="flex items-center gap-2">
                        <input type="hidden" name="userId" value={u.id} />
                        <select
                          name="role"
                          defaultValue={u.role}
                          className="rounded border border-zinc-300 bg-white px-2.5 py-1 text-xs"
                        >
                          <option value="customer">customer</option>
                          <option value="collaborator">collaborator</option>
                          <option value="admin">admin</option>
                          {canManageOwners && <option value="owner">owner</option>}
                        </select>
                        <button
                          type="submit"
                          className="rounded bg-zinc-900 px-3 py-1 text-xs font-semibold text-white hover:bg-zinc-800"
                        >
                          {t("updateRole")}
                        </button>
                      </form>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
