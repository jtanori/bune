import React from "react";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getCurrentUser } from "@/modules/auth/service";
import { can, isStaff } from "@/modules/auth/permissions";
import { readSetupState } from "@/modules/setup/wizard";
import { logoutAction } from "@/app/actions/auth";
import { Button } from "@/components/ui/button";
import { AdminShell } from "@/components/surfaces/admin/admin-shell";
import { DensitySwitch } from "@/components/surfaces/admin/density-switch";
import { AdminStatusBadge } from "@/components/surfaces/admin/admin-status-badge";
import type { AdminNavigationItem } from "@/components/surfaces/admin/admin-surface-contract";
import {
  setupNavigationBadge,
  type SetupReadOutcome,
} from "@/components/surfaces/admin/setup-nav-badge";

interface AdminLayoutProps {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}

/**
 * Admin area layout.
 *
 * Authorization stays here (ISS-203 keeps `ADMIN_SPEC.md` access control
 * untouched): the layout resolves the session, rejects anyone without
 * `portal:access`, and builds the navigation **already filtered** by
 * capability. The shell it renders is presentation only — it never sees a role
 * and cannot decide access.
 *
 * The route handler and page guards are unchanged and remain authoritative;
 * this layout check is the documented UI convenience, not authorization.
 */
export default async function AdminLayout({ children, params }: AdminLayoutProps) {
  const { locale } = await params;
  const user = await getCurrentUser();

  if (!user || !can(user.role, "portal:access")) {
    redirect(`/${locale}/login`);
  }

  const tAdmin = await getTranslations({ locale, namespace: "Admin" });
  const tCollab = await getTranslations({ locale, namespace: "Collaborator" });
  const tCommon = await getTranslations({ locale, namespace: "common" });
  const tAuth = await getTranslations({ locale, namespace: "Auth" });
  const isAdmin = isStaff(user.role);

  // A setup-state read must never break the admin area itself. It must also not
  // be reported as "complete" when it failed: collapsing a failure into `false`
  // tells the owner everything is fine at exactly the moment the check could not
  // run. The layout resolves the three states; the shell only renders them.
  const setupRead: SetupReadOutcome = await readSetupState()
    .then((state) => ({ ok: true as const, complete: state.complete }))
    .catch(() => ({ ok: false as const }));
  const setupBadge = setupNavigationBadge(setupRead, {
    incomplete: tAdmin("setupIncomplete"),
    complete: tAdmin("setupComplete"),
    unknown: tAdmin("setupUnknown"),
  });

  const href = (path: string) => `/${locale}/admin${path}`;

  // Collaborator-facing, capability-free links (every portal user holds these).
  const primaryNavigation: AdminNavigationItem[] = [
    { href: href(""), label: tAdmin("dashboard") },
    { href: href("/my-sessions"), label: tCollab("mySessions") },
    { href: href("/my-orders"), label: tCollab("myOrders") },
    { href: href("/my-calendar"), label: tCollab("myCalendar") },
    { href: href("/my-profile"), label: tCollab("myProfile") },
  ];

  // Staff-only operational links. `isStaff` is the same predicate the pages use;
  // the shell receives the *result*, never the role.
  const operationsNavigation: AdminNavigationItem[] = isAdmin
    ? [
        { href: href("/orders"), label: tAdmin("orders") },
        { href: href("/sessions"), label: tAdmin("sessions"), testId: "nav-sessions" },
        { href: href("/customers"), label: tAdmin("customers") },
        { href: href("/users"), label: tAdmin("users") },
        { href: href("/contact"), label: tAdmin("contact"), testId: "nav-contact" },
        { href: href("/arco"), label: tAdmin("privacy"), testId: "nav-privacy" },
        { href: href("/jobs"), label: tAdmin("jobs") },
        { href: href("/deliverables"), label: tAdmin("deliverables") },
        { href: href("/newsletter"), label: tAdmin("newsletter") },
        { href: href("/llm-costs"), label: tAdmin("llmCosts"), testId: "nav-llm-costs" },
      ]
    : [];

  const catalogNavigation: AdminNavigationItem[] = isAdmin
    ? [
        { href: href("/products"), label: tAdmin("products"), testId: "nav-products" },
        { href: href("/inventory"), label: tAdmin("inventory"), testId: "nav-inventory" },
        { href: href("/products/new"), label: `+ ${tAdmin("newProduct")}` },
      ]
    : [];

  // Owner-only governance links (`legal:manage`). The layout hides them; the
  // pages and actions reject nonowners independently.
  const ownerNavigation: AdminNavigationItem[] = can(user.role, "legal:manage")
    ? [
        {
          href: href("/setup"),
          label: tAdmin("setup"),
          testId: "nav-setup",
          // See `setupBadge`: computed here, rendered by the shell.
          badge: setupBadge,
        },
        {
          href: href("/settings/configuration"),
          label: tAdmin("configuration"),
          testId: "nav-configuration",
        },
        { href: href("/settings/legal"), label: tAdmin("legalSettings"), testId: "nav-legal" },
        { href: href("/compliance"), label: tAdmin("compliance"), testId: "nav-compliance" },
      ]
    : [];

  const navigation = [...primaryNavigation, ...operationsNavigation, ...catalogNavigation];

  return (
    <AdminShell
      locale={locale}
      brand={isAdmin ? tAdmin("title") : tCollab("portalTitle")}
      roleLabel={
        // The role chip is a label, not a control: it reuses the status badge
        // vocabulary so it renders the same way as every other admin status.
        <AdminStatusBadge status={user.role} tone={user.role === "owner" ? "brand" : "info"} />
      }
      navigation={navigation}
      secondaryNavigation={ownerNavigation}
      sessionControl={
        <form action={logoutAction} data-slot="admin-sign-out">
          <input type="hidden" name="locale" value={locale} />
          <Button type="submit" variant="ghost" size="sm" className="w-full justify-start">
            {tAuth("logout")}
          </Button>
        </form>
      }
      utilities={
        <DensitySwitch
          label={tAdmin("densityLabel")}
          options={{
            comfortable: tAdmin("densityComfortable"),
            compact: tAdmin("densityCompact"),
          }}
        />
      }
      skipLinkLabel={tCommon("skipToContent")}
    >
      {children}
    </AdminShell>
  );
}
