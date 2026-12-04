import { UserDTO } from "@/modules/identity/service";
import { type UserRole } from "@/modules/auth/permissions";

export class UnauthorizedError extends Error {
  constructor(message = "Authentication required") {
    super(message);
    this.name = "UnauthorizedError";
  }
}

export class ForbiddenError extends Error {
  constructor(message = "Access forbidden: insufficient permissions") {
    super(message);
    this.name = "ForbiddenError";
  }
}

/**
 * Asserts that a user is authenticated.
 */
export function assertAuthenticated(user: UserDTO | null): asserts user is UserDTO {
  if (!user) {
    throw new UnauthorizedError();
  }
}

/**
 * Asserts that an authenticated user is administrative staff (admin or owner).
 * `owner` inherits every admin capability, so guards that used to check for
 * exactly "admin" must accept both.
 */
export function assertStaff(
  user: UserDTO | null,
): asserts user is UserDTO & { role: "admin" | "owner" } {
  assertAuthenticated(user);
  if (user.role !== "admin" && user.role !== "owner") {
    throw new ForbiddenError("Administrative role required");
  }
}

/** @deprecated Use `assertStaff`; owner is now administrative staff. */
export const assertAdmin = assertStaff;

/**
 * Asserts that a user has one of the permitted roles.
 */
export function assertRole(
  user: UserDTO | null,
  allowedRoles: readonly UserRole[],
): asserts user is UserDTO {
  assertAuthenticated(user);
  if (!allowedRoles.includes(user.role)) {
    throw new ForbiddenError(`Permitted roles: ${allowedRoles.join(", ")}`);
  }
}
