import { UserDTO } from "@/modules/identity/service";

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
 * Asserts that an authenticated user possesses the 'admin' role.
 */
export function assertAdmin(user: UserDTO | null): asserts user is UserDTO & { role: "admin" } {
  assertAuthenticated(user);
  if (user.role !== "admin") {
    throw new ForbiddenError("Administrative role required");
  }
}

/**
 * Asserts that a user has one of the permitted roles.
 */
export function assertRole(user: UserDTO | null, allowedRoles: Array<"customer" | "admin">): asserts user is UserDTO {
  assertAuthenticated(user);
  if (!allowedRoles.includes(user.role)) {
    throw new ForbiddenError(`Permitted roles: ${allowedRoles.join(", ")}`);
  }
}
