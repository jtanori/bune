import { describe, it, expect } from "vitest";
import {
  registerCustomerAccount,
  authenticateUserCredentials,
} from "@/modules/identity/auth-session";

describe("Integration: Storefront Auth Credentials & Session Flow", () => {
  const uniqueEmail = `customer-${Date.now()}@example.com`;

  it("registers a customer account, hashes password with scrypt, and verifies login credentials", async () => {
    const registered = await registerCustomerAccount(uniqueEmail, "StrongPass!234");
    expect(registered.id).toBeDefined();
    expect(registered.email).toBe(uniqueEmail);
    expect(registered.role).toBe("customer");

    const validLogin = await authenticateUserCredentials(uniqueEmail, "StrongPass!234");
    expect(validLogin).not.toBeNull();
    expect(validLogin?.id).toBe(registered.id);

    const invalidLogin = await authenticateUserCredentials(uniqueEmail, "WrongPassword");
    expect(invalidLogin).toBeNull();
  });
});
