import { describe, it, expect } from "vitest";
import { can, assertCan } from "@/modules/auth/permissions";

describe("RBAC Capability Matrix (Customer, Collaborator, Admin)", () => {
  it("restricts customers from portal and backoffice capabilities", () => {
    expect(can("customer", "portal:access")).toBe(false);
    expect(can("customer", "orders:view_assigned")).toBe(false);
    expect(can("customer", "users:manage")).toBe(false);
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
  });

  it("grants admins all store capabilities", () => {
    expect(can("admin", "portal:access")).toBe(true);
    expect(can("admin", "orders:view_all")).toBe(true);
    expect(can("admin", "orders:assign")).toBe(true);
    expect(can("admin", "users:manage")).toBe(true);
    expect(can("admin", "catalog:manage")).toBe(true);
    expect(can("admin", "jobs:manage")).toBe(true);
  });
});
