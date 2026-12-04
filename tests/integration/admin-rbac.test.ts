import { afterAll, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/infrastructure/db/client";
import { users } from "@/infrastructure/db/schema";
import { POST as registerRoute } from "@/app/api/v1/auth/register/route";

const suffix = `${Date.now()}-rbac`;
const registrationEmail = `forged-role-${suffix}@example.com`;

describe("Integration: forged role cannot escalate (OWN-AC-02)", () => {
  afterAll(async () => {
    await db.delete(users).where(eq(users.email, registrationEmail));
  });

  it("ignores a role field on public registration and creates a customer", async () => {
    const response = await registerRoute(
      new NextRequest("https://shop.example.com/api/v1/auth/register", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          email: registrationEmail,
          password: "SecurePassword123!",
          role: "owner",
        }),
      }),
      { params: Promise.resolve({}) },
    );

    expect(response.status).toBe(201);
    const body = (await response.json()) as { data: { user: { role: string; email: string } } };
    expect(body.data.user.email).toBe(registrationEmail);
    expect(body.data.user.role).toBe("customer");

    const [row] = await db
      .select({ role: users.role })
      .from(users)
      .where(eq(users.email, registrationEmail))
      .limit(1);
    expect(row?.role).toBe("customer");
  });
});
