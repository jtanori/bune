import { describe, it, expect } from "vitest";
import { can, assertCan, isStaff, isOwner } from "@/modules/auth/permissions";

describe("RBAC Capability Matrix (Customer, Collaborator, Admin)", () => {
  it("restricts customers from portal and backoffice capabilities", () => {
    expect(can("customer", "portal:access")).toBe(false);
    expect(can("customer", "orders:view_assigned")).toBe(false);
    expect(can("customer", "users:manage")).toBe(false);
    expect(can("customer", "privacy:manage")).toBe(false);
    expect(() => assertCan({ role: "customer" }, "portal:access")).toThrow(/Forbidden/);
  });

  it("grants collaborators operational capabilities while blocking admin-only capabilities", () => {
    expect(can("collaborator", "portal:access")).toBe(true);
    expect(can("collaborator", "orders:view_assigned")).toBe(true);
    expect(can("collaborator", "orders:update_assigned")).toBe(true);
    expect(can("collaborator", "bookings:manage_own_schedule")).toBe(true);
    expect(can("collaborator", "bookings:conduct_session")).toBe(true);

    // Collaborators must NOT have store-wide admin capabilities
    expect(can("collaborator", "orders:view_all")).toBe(false);
    expect(can("collaborator", "orders:assign")).toBe(false);
    expect(can("collaborator", "users:manage")).toBe(false);
    expect(can("collaborator", "catalog:manage")).toBe(false);
    expect(can("collaborator", "jobs:manage")).toBe(false);
    expect(can("collaborator", "privacy:manage")).toBe(false);
  });

  it("grants admins all store capabilities", () => {
    expect(can("admin", "portal:access")).toBe(true);
    expect(can("admin", "orders:view_all")).toBe(true);
    expect(can("admin", "orders:assign")).toBe(true);
    expect(can("admin", "users:manage")).toBe(true);
    expect(can("admin", "catalog:manage")).toBe(true);
    expect(can("admin", "jobs:manage")).toBe(true);
    expect(can("admin", "privacy:manage")).toBe(true);
  });

  it("grants owners every admin capability plus owner-only governance (OWN-AC-01)", () => {
    for (const capability of [
      "portal:access",
      "orders:view_all",
      "orders:assign",
      "users:manage",
      "catalog:manage",
      "inventory:manage",
      "jobs:manage",
    ] as const) {
      expect(can("owner", capability), capability).toBe(true);
    }

    expect(can("owner", "legal:manage")).toBe(true);
    expect(can("owner", "owners:manage")).toBe(true);

    // Admins must not gain owner-only capabilities.
    expect(can("admin", "legal:manage")).toBe(false);
    expect(can("admin", "owners:manage")).toBe(false);
    expect(can("collaborator", "owners:manage")).toBe(false);
    expect(can("customer", "legal:manage")).toBe(false);
  });

  it("treats admin and owner as staff without widening collaborator scope", () => {
    expect(isStaff("admin")).toBe(true);
    expect(isStaff("owner")).toBe(true);
    expect(isStaff("collaborator")).toBe(false);
    expect(isStaff("customer")).toBe(false);
    expect(isOwner("owner")).toBe(true);
    expect(isOwner("admin")).toBe(false);
  });
});
