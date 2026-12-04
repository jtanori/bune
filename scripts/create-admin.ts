import { db } from "../src/infrastructure/db/client";
import { users } from "../src/infrastructure/db/schema";
import { hashPassword } from "../src/modules/identity/password";
import { assertAdminCreateAllowed } from "../src/infrastructure/db/production-guard";
import { collaboratorService } from "../src/modules/collaborators/service";
import { eq } from "drizzle-orm";

async function main() {
  const email = process.argv[2];
  const password = process.argv[3] || "AdminPassword123!";
  const role = (process.argv[4] || "admin") as "admin" | "collaborator" | "customer";

  if (!email) {
    console.error(
      "Usage: npm run admin:create -- <email> [password] [admin|collaborator|customer]"
    );
    process.exit(1);
  }

  if (!["admin", "collaborator", "customer"].includes(role)) {
    console.error("Refusing to create an owner through create-admin. Use scripts/promote-owner.ts.");
    process.exit(1);
  }

  assertAdminCreateAllowed("create-admin");

  const [existing] = await db.select().from(users).where(eq(users.email, email)).limit(1);
  const passwordHash = await hashPassword(password);

  if (existing) {
    await db
      .update(users)
      .set({ role: role as any, passwordHash, updatedAt: new Date() })
      .where(eq(users.id, existing.id));
    await collaboratorService.ensureCollaboratorProfile(existing.id);
    console.log(`✓ Updated existing user ${email} to role '${role}'`);
  } else {
    const [created] = await db
      .insert(users)
      .values({ email, passwordHash, role: role as any })
      .returning();
    await collaboratorService.ensureCollaboratorProfile(created!.id);
    console.log(`✓ Created new user ${email} with role '${role}'`);
  }

  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
