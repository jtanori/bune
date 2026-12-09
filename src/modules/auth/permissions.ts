export type UserRole = "customer" | "collaborator" | "admin" | "owner";

export type Capability =
  | "portal:access"
  | "orders:view_assigned"
  | "orders:update_assigned"
  | "orders:view_all"
  | "orders:assign"
  | "bookings:manage_own_schedule"
  | "bookings:conduct_session"
  | "bookings:manage_all"
  | "catalog:manage"
  | "inventory:manage"
  | "users:manage"
  | "jobs:manage"
  | "contact:manage"
  | "privacy:manage"
  | "legal:manage"
  | "settings:manage"
  | "owners:manage";

export const ASSIGNABLE_ROLES: readonly UserRole[] = ["customer", "collaborator", "admin", "owner"];

const ADMIN_CAPABILITIES: readonly Capability[] = [
  "portal:access",
  "orders:view_assigned",
  "orders:update_assigned",
  "orders:view_all",
  "orders:assign",
  "bookings:manage_own_schedule",
  "bookings:conduct_session",
  "bookings:manage_all",
  "catalog:manage",
  "inventory:manage",
  "users:manage",
  "jobs:manage",
  "settings:manage",
  // Contact inbox is staff work, not owner-only governance (ISS-167).
  "contact:manage",
  // ARCO inbox is operational staff work; every transition is audited, and the
  // decision to withhold records for a legal hold remains visible in the row.
  "privacy:manage",
];

const ROLE_CAPABILITIES: Record<UserRole, ReadonlySet<Capability>> = {
  customer: new Set<Capability>([]),
  collaborator: new Set<Capability>([
    "portal:access",
    "orders:view_assigned",
    "orders:update_assigned",
    "bookings:manage_own_schedule",
    "bookings:conduct_session",
  ]),
  admin: new Set<Capability>(ADMIN_CAPABILITIES),
  // Owner inherits every admin capability plus the owner-only governance and
  // legal capabilities (ADR-005, ADR-032).
  owner: new Set<Capability>([...ADMIN_CAPABILITIES, "legal:manage", "owners:manage"]),
};

export function can(role: string | null | undefined, capability: Capability): boolean {
  if (!role) return false;
  const normalized = role as UserRole;
  const set = ROLE_CAPABILITIES[normalized];
  if (!set) return false;
  return set.has(capability);
}

export function isStaff(role: string | null | undefined): boolean {
  return role === "admin" || role === "owner";
}

export function isOwner(role: string | null | undefined): boolean {
  return role === "owner";
}

export function assertCan(
  user: { id?: string; role: string } | null | undefined,
  capability: Capability,
): void {
  if (!user || !can(user.role, capability)) {
    throw new Error(`Forbidden: missing capability '${capability}'`);
  }
}

export function assertStaff(user: { role: string } | null | undefined): void {
  if (!user || !isStaff(user.role)) {
    throw new Error("Forbidden: staff role required");
  }
}
