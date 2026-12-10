/** Clear the delivery freeze only for the generation the operator verified. */
import postgres from "postgres";
import { postgresJsConnectionString } from "../src/infrastructure/db/urls";
import { CONFIGURATION_KEY } from "../src/modules/settings/registry";
import {
  CONTACT_DELIVERY_FREEZE_GENERATION_KEY,
  CONTACT_DELIVERY_FREEZE_KEY,
  CONTACT_DELIVERY_FREEZE_STATUS_KEY,
  CONTACT_DELIVERY_FREEZE_TARGET_KEY,
  CONTACT_DELIVERY_LOCK_KEY,
} from "../src/modules/contact/delivery-lock";
import { readDeliveryFreeze, thawProblem } from "./contact-delivery-freeze";
import { directDatabaseUrl } from "./deploy/database-url";

function arg(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  if (index < 0) return undefined;
  const value = process.argv[index + 1];
  if (!value || value.startsWith("--")) throw new Error(`${name} requires an operand`);
  return value;
}

async function main() {
  const generation = arg("--generation")?.trim();
  if (!generation) throw new Error("--generation is required");
  const confirmNoPromotion = process.argv.includes("--confirm-no-promotion");
  const confirmPromotedRestored = process.argv.includes("--confirm-promoted-restored");

  const sql = postgres(postgresJsConnectionString(directDatabaseUrl()), {
    max: 1,
    connect_timeout: 10,
    onnotice: () => {},
  });
  try {
    await sql`select pg_advisory_lock(${CONTACT_DELIVERY_LOCK_KEY})`;
    const [configuration] = await sql<{ value: Record<string, unknown> | null }[]>`
      select value from app_settings where key = ${CONFIGURATION_KEY} limit 1
    `;
    const current = readDeliveryFreeze(configuration?.value ?? undefined);
    const problem = thawProblem(current, generation, {
      confirmNoPromotion,
      confirmPromotedRestored,
    });
    if (problem) throw new Error(problem);
    console.log(
      `Clearing freeze generation ${current.generation} (target ${current.target ?? "unknown"}, status ${current.status ?? "unknown"}).`,
    );

    await sql`
      update app_settings
      set value = case
            when jsonb_typeof(value) = 'object'
              then value || jsonb_build_object(
                ${CONTACT_DELIVERY_FREEZE_KEY}::text, false,
                ${CONTACT_DELIVERY_FREEZE_GENERATION_KEY}::text, null::text,
                ${CONTACT_DELIVERY_FREEZE_TARGET_KEY}::text, null::text,
                ${CONTACT_DELIVERY_FREEZE_STATUS_KEY}::text, null::text
              )
            else jsonb_build_object(
              ${CONTACT_DELIVERY_FREEZE_KEY}::text, false,
              ${CONTACT_DELIVERY_FREEZE_GENERATION_KEY}::text, null::text,
              ${CONTACT_DELIVERY_FREEZE_TARGET_KEY}::text, null::text,
              ${CONTACT_DELIVERY_FREEZE_STATUS_KEY}::text, null::text
            )
          end,
          updated_at = now()
      where key = ${CONFIGURATION_KEY}
    `;
    console.log("Delivery freeze cleared for the verified generation.");
  } finally {
    await sql`select pg_advisory_unlock(${CONTACT_DELIVERY_LOCK_KEY})`.catch(() => {});
    await sql.end();
  }
}

main()
  .then(() => process.exit(0))
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : "Thaw failed");
    process.exit(1);
  });
