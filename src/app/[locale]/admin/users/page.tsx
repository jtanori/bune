import { withListBoundary } from "../_list-boundary";
import { PAGE_SIZE, pageNumber, paginationFooter, type ListQuery } from "../_pagination";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { db } from "@/infrastructure/db/client";
import { users } from "@/infrastructure/db/schema";
import { desc } from "drizzle-orm";
import { getCurrentUser } from "@/modules/auth/service";
import { can } from "@/modules/auth/permissions";
import {
  updateUserRoleAction,
  revokeUserSessionsAction,
  revokeAllSessionsAction,
} from "@/app/actions/portal";
import { RevokeSessionsForm } from "@/components/admin/revoke-sessions-form";
import { AdminTemplate } from "@/components/surfaces/admin/admin-template";
import { AdminDataTable } from "@/components/surfaces/admin/admin-data-table";
import { AdminFormSection } from "@/components/surfaces/admin/admin-form-section";
import { AdminStatusBadge } from "@/components/surfaces/admin/admin-status-badge";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { TableCell, TableRow } from "@/components/ui/table";

/**
 * Users & roles (ISS-203).
 *
 * Route responsibilities stay here: `users:manage` gate, the user query, the
 * `owners:manage` capability check, and the `updateUserRoleAction` wiring. The
 * surface only renders rows.
 *
 * The target-role `<select>` keeps literal `value="customer|collaborator|
 * admin|owner"` options: that is the *target* of a governed action, not an
 * authority check (`tests/unit/role-source-static.test.ts` allowlists
 * `formData.get("role")` in the action, and no `role === "..."` comparison is
 * added here).
 */
interface UsersPageProps {
  params: Promise<{ locale: string }>;
  searchParams: Promise<ListQuery>;
}

async function UsersContent({
  params,
  searchParams,
  canManageOwners,
}: UsersPageProps & { canManageOwners: boolean }) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Admin" });
  const query = await searchParams;
  const page = pageNumber(query.page);
  const result = await db
    .select()
    .from(users)
    .orderBy(desc(users.createdAt), desc(users.id))
    .limit(PAGE_SIZE + 1)
    .offset((page - 1) * PAGE_SIZE);
  const allUsers = result.slice(0, PAGE_SIZE);
  const footer = await paginationFooter(
    locale,
    `/${locale}/admin/users`,
    query,
    page,
    result.length > PAGE_SIZE,
  );

  const columns = [
    { id: "email", header: t("email") },
    { id: "role", header: t("role") },
    { id: "mfa", header: t("mfa") },
    { id: "actions", header: t("updateRole"), align: "end" as const },
  ];

  return (
    <AdminTemplate title={t("users")} description={t("usersSubtitle")} data-testid="admin-users">
      <AdminFormSection title={t("sessionsTitle")}>
        <p className="text-sm text-fg-muted">{t("revokeAllDescription")}</p>
        <RevokeSessionsForm
          action={revokeAllSessionsAction}
          label={t("revokeAllSessions")}
          confirmation={t("revokeAllConfirm")}
        />
      </AdminFormSection>
      <AdminFormSection flush>
        <AdminDataTable
          caption={t("users")}
          columns={columns}
          rows={allUsers}
          footer={footer}
          rowKey={(row) => row.id}
          emptyTitle={t("users")}
          emptyDescription={t("usersSubtitle")}
          renderRow={(row) => (
            <TableRow>
              <TableCell className="font-medium">{row.email}</TableCell>
              <TableCell>
                <AdminStatusBadge
                  status={row.role}
                  tone={row.role === "owner" ? "brand" : "neutral"}
                  className="capitalize"
                />
              </TableCell>
              <TableCell className="text-xs text-fg-muted">
                {row.mfaEnabled ? t("mfaOn") : t("mfaOff")}
              </TableCell>
              <TableCell>
                {row.role === "owner" && !canManageOwners ? (
                  <span className="text-xs text-fg-muted">{t("ownerReadOnly")}</span>
                ) : (
                  <form
                    action={updateUserRoleAction}
                    className="flex flex-wrap items-center justify-end gap-2"
                  >
                    <input type="hidden" name="userId" value={row.id} />
                    <Select name="role" defaultValue={row.role} size="sm" aria-label={t("role")}>
                      <option value="customer">customer</option>
                      <option value="collaborator">collaborator</option>
                      <option value="admin">admin</option>
                      {canManageOwners && <option value="owner">owner</option>}
                    </Select>
                    <Button type="submit" variant="secondary" size="sm">
                      {t("updateRole")}
                    </Button>
                  </form>
                )}
                <RevokeSessionsForm
                  action={revokeUserSessionsAction}
                  userId={row.id}
                  label={t("revokeUserSessions")}
                  confirmation={t("revokeUserConfirm", { email: row.email })}
                />
              </TableCell>
            </TableRow>
          )}
        />
      </AdminFormSection>

      <AdminFormSection title={t("lastOwnerRuleTitle")} tone="muted">
        <p className="text-sm text-fg-muted">{t("lastOwnerRule")}</p>
      </AdminFormSection>
    </AdminTemplate>
  );
}

const UsersList = withListBoundary(UsersContent);

// Resolve capability denial before a loading fallback can commit HTTP headers.
export default async function AdminUsersPage(props: UsersPageProps) {
  const { locale } = await props.params;
  const actor = await getCurrentUser();
  if (!actor || !can(actor.role, "users:manage")) redirect(`/${locale}/admin`);
  return <UsersList {...props} canManageOwners={can(actor.role, "owners:manage")} />;
}
