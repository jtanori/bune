/** Staff-only operational reconciliation. See docs/operations/OPERATIONS.md before use. */
import { eq } from "drizzle-orm";
import { db } from "../src/infrastructure/db/client";
import { users } from "../src/infrastructure/db/schema";
import { can } from "../src/modules/auth/permissions";
import { reconcileContactDelivery } from "../src/modules/contact/service";
import { parseReconcileArgs } from "./reconcile-contact-delivery-args";

async function main() {
  const input = parseReconcileArgs(process.argv.slice(2));

  const [actor] = await db
    .select({ id: users.id, role: users.role, isActive: users.isActive })
    .from(users)
    .where(eq(users.id, input.actorId))
    .limit(1);
  if (!actor || !actor.isActive || !can(actor.role, "contact:manage")) {
    throw new Error("An active staff user with contact:manage is required");
  }

  await reconcileContactDelivery({
    id: input.id,
    actorUserId: actor.id,
    attemptId: input.attemptId,
    acknowledgmentAttemptId: input.acknowledgmentAttemptId,
    notification: input.notification,
    acknowledgment: input.acknowledgment,
  });
  console.log("Contact delivery reconciled and audited.");
}

main()
  .then(() => process.exit(0))
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : "Reconciliation failed");
    process.exit(1);
  });
