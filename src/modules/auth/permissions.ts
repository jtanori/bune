export type UserRole = "customer" | "collaborator" | "admin";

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
  | "jobs:manage";

const ROLE_CAPABILITIES: Record<UserRole, ReadonlySet<Capability>> = {
  customer: new Set<Capability>([]),
  collaborator: new Set<Capability>([
    "portal:access",
    "orders:view_assigned",
    "orders:update_assigned",
    "bookings:manage_own_schedule",
    "bookings:conduct_session",
  ]),
  admin: new Set<Capability>([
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
  ]),
};

export function can(role: string | null | undefined, capability: Capability): boolean {
  if (!role) return false;
  const normalized = role as UserRole;
  const set = ROLE_CAPABILITIES[normalized];
  if (!set) return false;
  return set.has(capability);
}

export function assertCan(
  user: { id?: string; role: string } | null | undefined,
  capability: Capability
): void {
  if (!user || !can(user.role, capability)) {
    throw new Error(`Forbidden: missing capability '${capability}'`);
  }
}
