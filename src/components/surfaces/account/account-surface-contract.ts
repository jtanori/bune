import * as React from "react";
import type {
  SurfaceState,
  SurfaceStateProps,
} from "@/components/surfaces/admin/admin-surface-contract";

/**
 * Account surface contract (ISS-203, DESIGN-SYSTEM-SPEC.md §5.3 `Account`).
 *
 * The account page is the customer-facing sibling of `AdminTemplate`: same tab
 * switch, same section cards, same state regions. It is presentation only — the
 * route under `src/app/[locale]/account` owns the session check, the queries
 * (orders, bookings, deliverables), the MFA lookup, the tab choice, and every
 * server action. Region order is `nav`, `overview`, `sessions`, `orders`,
 * `deliverables`, `security` (§5.3) and a slot may replace a region but never
 * reorder it (§5.2 rule 2).
 *
 * Deliberate absences, so the surface cannot become a data boundary:
 * - no session, user, or role prop: identity is caller-rendered `identity`;
 * - no `totalInCents`/`subtotalInCents` prop: money arrives as a formatted node
 *   inside `orders` rows (ISS-203 AC-03, revenue opacity by construction);
 * - no `mfaSecret` prop: the route decides whether a secret may be shown.
 */

/** Region identifiers, in the §5.3 order. */
export type AccountRegion =
  "nav" | "overview" | "sessions" | "orders" | "deliverables" | "security";

export const ACCOUNT_REGION_ORDER: readonly AccountRegion[] = [
  "nav",
  "overview",
  "sessions",
  "orders",
  "deliverables",
  "security",
] as const;

export interface AccountTabItem {
  id: string;
  label: React.ReactNode;
  href: string;
  /** The route's current tab; drives `aria-current="page"`. */
  current?: boolean;
  testId?: string;
}

export interface AccountOverviewMetric {
  id: string;
  label: string;
  value: React.ReactNode;
  testId?: string;
}

export interface AccountSurfaceProps extends Omit<SurfaceStateProps, "children"> {
  /** Extra body content appended after the active tab region. */
  children?: React.ReactNode;
  title: React.ReactNode;
  /** Caller-formatted identity line (email + role label). Never a raw user row. */
  identity?: React.ReactNode;
  /** Header utilities: admin link, sign-out form. */
  utilities?: React.ReactNode;
  /** Active tab id; the surface only renders the matching region. */
  activeTab: string;
  tabs: readonly AccountTabItem[];
  /** Accessible name for the tab landmark. */
  navLabel: string;
  /** Metric tiles for the `overview` region. */
  metrics?: readonly AccountOverviewMetric[];
  /** Content for the tab regions; supplied by the route. */
  overview?: React.ReactNode;
  sessions?: React.ReactNode;
  orders?: React.ReactNode;
  deliverables?: React.ReactNode;
  security?: React.ReactNode;
  /** Per-region replacement; wins over the matching content prop. */
  slots?: Partial<Record<AccountRegion, React.ReactNode>>;
  /** Per-state replacement; wins over the default state region. */
  stateLabels?: { loading?: string; empty?: string; error?: string; unauthorized?: string };
  className?: string;
  "data-testid"?: string;
}

export type { SurfaceState };
