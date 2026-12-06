import React from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getCurrentUser } from "@/modules/auth/service";
import { can, isStaff } from "@/modules/auth/permissions";
import { readSetupState } from "@/modules/setup/wizard";

interface AdminLayoutProps {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}

export default async function AdminLayout({ children, params }: AdminLayoutProps) {
  const { locale } = await params;
  const user = await getCurrentUser();

  if (!user || !can(user.role, "portal:access")) {
    redirect(`/${locale}/login`);
  }

  const tAdmin = await getTranslations({ locale, namespace: "Admin" });
  const tCollab = await getTranslations({ locale, namespace: "Collaborator" });
  const isAdmin = isStaff(user.role);
  // A setup-state read must never break the admin area itself; if it fails the
  // nav entry simply renders without its "unfinished" marker.
  const setupIncomplete = await readSetupState()
    .then((state) => !state.complete)
    .catch(() => false);

  return (
    <div className="min-h-screen bg-zinc-50">
      <div className="border-b border-zinc-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <h1 className="text-lg font-extrabold tracking-tight text-zinc-900">
              {isAdmin ? tAdmin("title") : tCollab("portalTitle")}
            </h1>
            <span className="rounded-full bg-zinc-900 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">
              {user.role}
            </span>
          </div>

          <nav className="flex flex-wrap items-center gap-2 text-xs font-semibold">
            <Link
              href={`/${locale}/admin`}
              className="rounded-md px-3 py-1.5 text-zinc-700 hover:bg-zinc-100"
            >
              {tAdmin("dashboard")}
            </Link>
            <Link
              href={`/${locale}/admin/my-sessions`}
              className="rounded-md px-3 py-1.5 text-zinc-700 hover:bg-zinc-100"
            >
              {tCollab("mySessions")}
            </Link>
            <Link
              href={`/${locale}/admin/my-orders`}
              className="rounded-md px-3 py-1.5 text-zinc-700 hover:bg-zinc-100"
            >
              {tCollab("myOrders")}
            </Link>
            <Link
              href={`/${locale}/admin/my-calendar`}
              className="rounded-md px-3 py-1.5 text-zinc-700 hover:bg-zinc-100"
            >
              {tCollab("myCalendar")}
            </Link>
            <Link
              href={`/${locale}/admin/my-profile`}
              className="rounded-md px-3 py-1.5 text-zinc-700 hover:bg-zinc-100"
            >
              {tCollab("myProfile")}
            </Link>

            {isAdmin && (
              <>
                <span className="text-zinc-300">|</span>
                <Link
                  href={`/${locale}/admin/orders`}
                  className="rounded-md px-3 py-1.5 text-zinc-700 hover:bg-zinc-100"
                >
                  {tAdmin("orders")}
                </Link>
                <Link
                  href={`/${locale}/admin/sessions`}
                  className="rounded-md px-3 py-1.5 text-zinc-700 hover:bg-zinc-100"
                  data-testid="nav-sessions"
                >
                  {tAdmin("sessions")}
                </Link>
                <Link
                  href={`/${locale}/admin/users`}
                  className="rounded-md px-3 py-1.5 text-zinc-700 hover:bg-zinc-100"
                >
                  {tAdmin("users")}
                </Link>
                <Link
                  href={`/${locale}/admin/contact`}
                  className="rounded-md px-3 py-1.5 text-zinc-700 hover:bg-zinc-100"
                  data-testid="nav-contact"
                >
                  {tAdmin("contact")}
                </Link>
                <Link
                  href={`/${locale}/admin/jobs`}
                  className="rounded-md px-3 py-1.5 text-zinc-700 hover:bg-zinc-100"
                >
                  {tAdmin("jobs")}
                </Link>
                <Link
                  href={`/${locale}/admin/llm-costs`}
                  className="rounded-md px-3 py-1.5 text-zinc-700 hover:bg-zinc-100"
                  data-testid="nav-llm-costs"
                >
                  {tAdmin("llmCosts")}
                </Link>
                <Link
                  href={`/${locale}/admin/products`}
                  className="rounded-md px-3 py-1.5 text-zinc-700 hover:bg-zinc-100"
                  data-testid="nav-products"
                >
                  {tAdmin("products")}
                </Link>
                <Link
                  href={`/${locale}/admin/inventory`}
                  className="rounded-md px-3 py-1.5 text-zinc-700 hover:bg-zinc-100"
                  data-testid="nav-inventory"
                >
                  {tAdmin("inventory")}
                </Link>
                <Link
                  href={`/${locale}/admin/products/new`}
                  className="rounded-md bg-zinc-900 px-3 py-1.5 text-white hover:bg-zinc-800"
                >
                  + {tAdmin("newProduct")}
                </Link>
              </>
            )}
            {can(user.role, "legal:manage") && <>
              <Link
                href={`/${locale}/admin/setup`}
                className={`rounded-md px-3 py-1.5 hover:bg-zinc-100 ${
                  setupIncomplete ? "text-amber-700 font-bold" : "text-zinc-700"
                }`}
                data-testid="nav-setup"
                data-incomplete={setupIncomplete}
              >
                {tAdmin("setup")}
                {setupIncomplete && <span aria-hidden> •</span>}
              </Link>
              <Link href={`/${locale}/admin/settings/configuration`} className="rounded-md px-3 py-1.5 text-zinc-700 hover:bg-zinc-100" data-testid="nav-configuration">{tAdmin("configuration")}</Link>
              <Link href={`/${locale}/admin/settings/legal`} className="rounded-md px-3 py-1.5 text-zinc-700 hover:bg-zinc-100" data-testid="nav-legal">{tAdmin("legalSettings")}</Link>
              <Link href={`/${locale}/admin/compliance`} className="rounded-md px-3 py-1.5 text-zinc-700 hover:bg-zinc-100" data-testid="nav-compliance">{tAdmin("compliance")}</Link>
            </>}
          </nav>
        </div>
      </div>

      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">{children}</div>
    </div>
  );
}
