import { Suspense } from "react";
import AdminLoading from "./_list-loading";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { db } from "@/infrastructure/db/client";
import {
  products,
  productVariants,
  inventoryLevels,
  orders,
  jobs,
  bookings,
} from "@/infrastructure/db/schema";
import { eq, desc, and, gte, lt } from "drizzle-orm";
import { getCurrentUser } from "@/modules/auth/service";
import { collaboratorService } from "@/modules/collaborators/service";
import { isBookingEnabledForUser } from "@/modules/booking/preference";
import { adjustInventoryAction } from "@/app/actions/commerce";
import { formatMoney } from "@/modules/pricing/calculator";
import { CurrencyCode } from "@/modules/pricing/types";
import { storePolicy } from "@/config/policy";
import { AdminTemplate } from "@/components/surfaces/admin/admin-template";
import { AdminStatCard, AdminStatGrid } from "@/components/surfaces/admin/admin-stat-card";
import { AdminFormSection } from "@/components/surfaces/admin/admin-form-section";
import { AdminStatusBadge } from "@/components/surfaces/admin/admin-status-badge";
import { Button } from "@/components/ui/button";
import { DashboardInventoryTable, DashboardRecentOrdersTable } from "./dashboard-tables";

async function DashboardContent({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const user = await getCurrentUser();
  const tAdmin = await getTranslations({ locale, namespace: "Admin" });
  const tCollab = await getTranslations({ locale, namespace: "Collaborator" });

  if (!user) return null;

  // COLLABORATOR OPERATIONAL VIEW (Zero revenue figures — proven at the query
  // level by OperationalAssignedOrder, which excludes all money columns;
  // ISS-117 DASH-P1-AC-05).
  if (user.role === "collaborator") {
    const profile = await collaboratorService.ensureCollaboratorProfile(user.id);
    const bookingEnabled = await isBookingEnabledForUser(user.id);
    const assignedOrders = await collaboratorService.getAssignedOrdersForCollaborator(user.id);
    const mySessions = bookingEnabled
      ? await collaboratorService.getCollaboratorSessions(user.id)
      : [];

    return (
      <AdminTemplate
        title={tCollab("portalTitle")}
        description={tCollab("sessionsSubtitle")}
        data-testid="collaborator-dashboard"
      >
        <AdminStatGrid className={bookingEnabled ? "sm:grid-cols-3" : "sm:grid-cols-1"}>
          {bookingEnabled ? (
            <AdminStatCard label={tCollab("mySessions")} value={mySessions.length} />
          ) : null}
          <AdminStatCard label={tCollab("myOrders")} value={assignedOrders.length} />
          {bookingEnabled ? (
            <AdminStatCard
              label={tCollab("acceptingBookings")}
              value={profile.isAcceptingBookings ? "Active" : "Paused"}
              hint={profile.timezone}
              tone={profile.isAcceptingBookings ? "success" : "warning"}
            />
          ) : null}
        </AdminStatGrid>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {bookingEnabled ? (
            <AdminStatCard
              label={tCollab("myCalendar")}
              value="→"
              hint={tCollab("calendarSubtitle")}
              href={`/${locale}/admin/my-calendar`}
            />
          ) : null}
          <AdminStatCard
            label={tCollab("myOrders")}
            value="→"
            hint={tCollab("ordersSubtitle")}
            href={`/${locale}/admin/my-orders`}
          />
        </div>
      </AdminTemplate>
    );
  }

  // ADMIN FULL BACKOFFICE VIEW
  const [
    allVariants,
    allProducts,
    allInventory,
    recentOrders,
    allJobs,
    allBookings,
    todaySessions,
  ] = await Promise.all([
    db.select().from(productVariants).orderBy(productVariants.sku, productVariants.id),
    db.select().from(products),
    db.select().from(inventoryLevels),
    db.select().from(orders).orderBy(desc(orders.createdAt), desc(orders.id)).limit(20),
    db.select().from(jobs),
    db.select().from(bookings),
    countTodaySessions(),
  ]);

  const lowStockThreshold = storePolicy.inventory.lowStockThreshold;

  const inventoryRows = allVariants.map((v) => {
    const prod = allProducts.find((p) => p.id === v.productId);
    const inv = allInventory.find((i) => i.variantId === v.id);
    return {
      variantId: v.id,
      productTitle: prod?.title ?? "Product",
      variantName: v.name,
      sku: v.sku,
      totalStock: inv?.totalStock ?? 0,
      reservedStock: inv?.reservedStock ?? 0,
      availableStock: inv?.availableStock ?? 0,
    };
  });

  const pendingJobsCount = allJobs.filter((j) => j.status === "pending").length;
  const failedJobsCount = allJobs.filter((j) => j.status === "failed").length;
  const lowStockCount = inventoryRows.filter((r) => r.availableStock <= lowStockThreshold).length;

  return (
    <AdminTemplate title={tAdmin("title")}>
      {/* KPI Cards */}
      <AdminStatGrid className="sm:grid-cols-3 lg:grid-cols-6">
        <AdminStatCard label={tAdmin("orders")} value={recentOrders.length} />
        <AdminStatCard label={tAdmin("products")} value={allProducts.length} />
        <AdminStatCard label={tAdmin("allBookings")} value={allBookings.length} />
        <AdminStatCard label={tAdmin("pendingJobs")} value={pendingJobsCount} />
        {/* ISS-117 DASH-P1-AC-05: low-stock + failed-jobs KPIs (threshold from storePolicy) */}
        <AdminStatCard
          label={tAdmin("lowStock")}
          value={lowStockCount}
          tone={lowStockCount > 0 ? "warning" : "default"}
          data-testid="low-stock-kpi"
        />
        <AdminStatCard
          label={tAdmin("failedJobs")}
          value={failedJobsCount}
          tone={failedJobsCount > 0 ? "danger" : "default"}
          data-testid="failed-jobs-kpi"
        />
      </AdminStatGrid>

      {/* Today's sessions */}
      <AdminFormSection title={tAdmin("todaySessions")} data-testid="today-sessions">
        <p className="text-3xl font-semibold tabular-nums text-fg-default">{todaySessions}</p>
      </AdminFormSection>

      {/* Inventory Management Table */}
      <AdminFormSection
        title={tAdmin("inventory")}
        actions={
          <Button asChild variant="outline" size="sm">
            <Link href={`/${locale}/admin/inventory`}>{tAdmin("inventory")}</Link>
          </Button>
        }
      >
        <p className="text-xs text-fg-muted">{tAdmin("listPreview")}</p>
        <DashboardInventoryTable
          rows={inventoryRows.slice(0, 20)}
          locale={locale}
          lowStockThreshold={lowStockThreshold}
          adjustAction={adjustInventoryAction}
          labels={{
            caption: tAdmin("inventory"),
            product: tAdmin("products"),
            sku: "SKU",
            total: tAdmin("totalStock"),
            reserved: tAdmin("reservedStock"),
            available: tAdmin("availableStock"),
            adjust: tAdmin("adjustStock"),
            empty: tAdmin("noProductsFound"),
          }}
        />
      </AdminFormSection>

      {/* Recent Orders */}
      <AdminFormSection
        title={tAdmin("orders")}
        actions={
          <Button asChild variant="ghost" size="sm">
            <Link href={`/${locale}/admin/orders`}>{tAdmin("manageOrdersLink")} →</Link>
          </Button>
        }
      >
        <p className="text-xs text-fg-muted">{tAdmin("listPreview")}</p>
        <DashboardRecentOrdersTable
          rows={recentOrders.map((order) => ({
            id: order.id,
            orderNumber: order.orderNumber,
            status: order.status,
            total: formatMoney(order.totalInCents, order.currency as CurrencyCode, locale),
          }))}
          locale={locale}
          labels={{
            caption: tAdmin("orders"),
            orderNumber: tAdmin("orderNumber"),
            amount: tAdmin("amount"),
            status: tAdmin("status"),
            empty: tAdmin("noOrdersFound"),
          }}
        />
      </AdminFormSection>
    </AdminTemplate>
  );
}

/**
 * Count bookings scheduled for today (local day window from midnight to
 * midnight tomorrow). ISS-117 DASH-P1-AC-05.
 */
async function countTodaySessions(): Promise<number> {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setDate(end.getDate() + 1);

  const rows = await db
    .select({ id: bookings.id })
    .from(bookings)
    .where(and(gte(bookings.scheduledStartAt, start), lt(bookings.scheduledStartAt, end)));
  return rows.length;
}

// Page-local boundary: a root loading.tsx would also stream owner-only routes
// before their notFound authorization decision, changing their HTTP status.
export default function AdminDashboardPage(props: { params: Promise<{ locale: string }> }) {
  return (
    <Suspense fallback={<AdminLoading />}>
      <DashboardContent {...props} />
    </Suspense>
  );
}
