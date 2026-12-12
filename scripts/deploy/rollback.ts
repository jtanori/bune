#!/usr/bin/env npx tsx
/**
 * Rollback guard and execution (ISS-128 §H).
 *
 * Auto rollback is limited to schema-compatible smoke failures. Contract
 * releases and database outages are refused; those recover from the backup.
 */
import {
  assertRollbackTargetIsDifferent,
  canAutoRollback,
  canManualRollback,
  deliveryClaimRollbackProblem,
  expectedRollbackCurrentTarget,
} from "./rollback-policy";
import { hasAppliedContractMigration, readState, updateState } from "./state";
import { evaluateProductionSettings } from "./production-settings";
import {
  createVercelApiClient,
  expectedProductionHosts,
  rollbackAndVerifyProductionTarget,
  verifyRollbackCurrentTarget,
  VercelRollbackNotAppliedError,
} from "./vercel";
import { directDatabaseUrl, runtimeDatabaseUrl, sameDatabaseIdentity } from "./database-url";
import postgres from "postgres";
import { randomUUID } from "node:crypto";
import { postgresJsConnectionString } from "../../src/infrastructure/db/urls";
import { CONFIGURATION_KEY } from "../../src/modules/settings/registry";
import {
  CONTACT_DELIVERY_FREEZE_GENERATION_KEY,
  CONTACT_DELIVERY_FREEZE_KEY,
  CONTACT_DELIVERY_FREEZE_STATUS_KEY,
  CONTACT_DELIVERY_FREEZE_TARGET_KEY,
  CONTACT_DELIVERY_LOCK_KEY,
} from "../../src/modules/contact/delivery-lock";
import {
  readDeliveryFreeze,
  unknownRollbackProblem,
  type DeliveryFreezeState,
} from "../contact-delivery-freeze";

interface ClaimFence {
  count: number;
  was: DeliveryFreezeState;
  setFreeze: (state: DeliveryFreezeState) => Promise<void>;
  readFreeze: () => Promise<DeliveryFreezeState>;
  release: () => Promise<void>;
}

async function databaseIdentity(
  client: ReturnType<typeof postgres>,
): Promise<{ oid: string; name: string }> {
  const [row] = await client<{ oid: string; name: string }[]>`
    select oid::text as oid, datname as name from pg_database
    where datname = current_database() limit 1
  `;
  if (!row) throw new Error("Could not identify the connected database");
  return row;
}

/**
 * Hold the exclusive claim lock across the check and the Vercel promotion, so
 * a contact submission or retry cannot acquire a claim during the handoff.
 */
async function openDeliveryClaimFence(): Promise<ClaimFence> {
  const url = directDatabaseUrl();
  const runtimeUrl = runtimeDatabaseUrl();
  const options = { max: 1, connect_timeout: 10, onnotice: () => {} };
  const sql = postgres(postgresJsConnectionString(url), options);
  const runtimeSql = postgres(postgresJsConnectionString(runtimeUrl), options);
  // The freeze is only meaningful if the serving application reads the same
  // database. Compare the database OID/name across both connections.
  try {
    const [fenceIdentity, runtimeIdentity] = await Promise.all([
      databaseIdentity(sql),
      databaseIdentity(runtimeSql),
    ]);
    if (!sameDatabaseIdentity(fenceIdentity, runtimeIdentity)) {
      throw new Error(
        "The direct fence database does not match the Vercel runtime database; refusing rollback",
      );
    }
  } catch (error) {
    await sql.end().catch(() => {});
    await runtimeSql.end().catch(() => {});
    throw error;
  }
  try {
    await sql`select pg_advisory_lock(${CONTACT_DELIVERY_LOCK_KEY})`;
  } catch (error) {
    await runtimeSql.end().catch(() => {});
    await sql.end();
    throw error;
  }
  let released = false;
  const release = async () => {
    if (released) return;
    released = true;
    try {
      await sql`select pg_advisory_unlock(${CONTACT_DELIVERY_LOCK_KEY})`;
    } finally {
      await sql.end();
    }
  };
  const readFreeze = async (): Promise<DeliveryFreezeState> => {
    const [configuration] = await sql<{ value: Record<string, unknown> | null }[]>`
      select value from app_settings where key = ${CONFIGURATION_KEY} limit 1
    `;
    return readDeliveryFreeze(configuration?.value ?? undefined);
  };
  const setFreeze = async (state: DeliveryFreezeState) => {
    await sql`
      insert into app_settings (key, value, updated_at)
      values (
        ${CONFIGURATION_KEY},
        jsonb_build_object(
          ${CONTACT_DELIVERY_FREEZE_KEY}::text, ${state.frozen}::boolean,
          ${CONTACT_DELIVERY_FREEZE_GENERATION_KEY}::text, ${state.generation}::text,
          ${CONTACT_DELIVERY_FREEZE_TARGET_KEY}::text, ${state.target}::text,
          ${CONTACT_DELIVERY_FREEZE_STATUS_KEY}::text, ${state.status}::text
        ),
        now()
      )
      on conflict (key) do update
      set value = case
            when jsonb_typeof(app_settings.value) = 'object'
              then app_settings.value || jsonb_build_object(
                ${CONTACT_DELIVERY_FREEZE_KEY}::text, ${state.frozen}::boolean,
                ${CONTACT_DELIVERY_FREEZE_GENERATION_KEY}::text, ${state.generation}::text,
                ${CONTACT_DELIVERY_FREEZE_TARGET_KEY}::text, ${state.target}::text,
                ${CONTACT_DELIVERY_FREEZE_STATUS_KEY}::text, ${state.status}::text
              )
            else jsonb_build_object(
              ${CONTACT_DELIVERY_FREEZE_KEY}::text, ${state.frozen}::boolean,
              ${CONTACT_DELIVERY_FREEZE_GENERATION_KEY}::text, ${state.generation}::text,
              ${CONTACT_DELIVERY_FREEZE_TARGET_KEY}::text, ${state.target}::text,
              ${CONTACT_DELIVERY_FREEZE_STATUS_KEY}::text, ${state.status}::text
            )
          end,
          updated_at = now()
    `;
  };
  // OID/name can collide across isolated branches/clones. Prove the serving
  // connection sees the same settings row with a nonce witness.
  const witnessKey = "__deployFenceWitness";
  const witness = randomUUID();
  let witnessError: unknown;
  try {
    await sql`
      insert into app_settings (key, value, updated_at)
      values (
        ${CONFIGURATION_KEY},
        jsonb_build_object(${witnessKey}::text, ${witness}::text),
        now()
      )
      on conflict (key) do update
      set value = case
        when jsonb_typeof(app_settings.value) = 'object'
          then app_settings.value || jsonb_build_object(${witnessKey}::text, ${witness}::text)
        else jsonb_build_object(${witnessKey}::text, ${witness}::text)
      end,
      updated_at = now()
    `;
    const [row] = await runtimeSql<{ witness: string | null }[]>`
      select value->>${witnessKey} as witness from app_settings
      where key = ${CONFIGURATION_KEY} limit 1
    `;
    if (row?.witness !== witness) {
      throw new Error(
        "The direct fence database does not match the Vercel runtime database (witness mismatch); refusing rollback",
      );
    }
  } catch (error) {
    witnessError = error;
  } finally {
    await sql`
      update app_settings
      set value = case
            when jsonb_typeof(value) = 'object' then value - ${witnessKey}
            else value
          end,
          updated_at = now()
      where key = ${CONFIGURATION_KEY}
    `.catch(() => {});
    await runtimeSql.end().catch(() => {});
  }
  if (witnessError) {
    await release();
    throw witnessError;
  }
  const was = await readFreeze();
  try {
    const [row] = await sql<{ count: number }[]>`
      select count(*)::int as count from contact_messages
      where notification_attempt_id is not null or acknowledgment_attempt_id is not null
    `;
    return { count: row?.count ?? 0, was, setFreeze, readFreeze, release };
  } catch (error) {
    // A database from before the expand migration has no claim columns; keep
    // the freeze state we already read so the repeat-rollback guard survives.
    if (error && typeof error === "object" && (error as { code?: string }).code === "42703") {
      return { count: 0, was, setFreeze, readFreeze, release };
    }
    await release();
    throw error;
  }
}

function argValue(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

async function main(): Promise<void> {
  const tag = argValue("--tag") ?? process.env.RELEASE_TAG;
  const sha = argValue("--sha") ?? process.env.RELEASE_SHA ?? process.env.GITHUB_SHA ?? "unknown";
  const auto = process.argv.includes("--auto");
  const dryRun = process.argv.includes("--dry-run");
  const targetArg = argValue("--target") ?? "previous";

  if (!tag) {
    console.error("[release:rollback] --tag is required");
    process.exit(1);
  }

  const state = readState(tag);
  if (!state) {
    console.error(`[release:rollback] no state for ${tag}`);
    process.exit(1);
  }

  const smokeChecks = state.smoke?.checks ?? [];
  const checkOk = (name: string): boolean =>
    smokeChecks.find((entry) => entry.name === name)?.ok ?? true;
  const context = {
    contractApplied: process.env.CONTRACT_APPLIED === "true" || hasAppliedContractMigration(state),
    migrationFailed: process.env.MIGRATION_FAILED === "true",
    healthOk:
      process.env.HEALTH_OK === undefined ? checkOk("health") : process.env.HEALTH_OK === "true",
    readyOk:
      process.env.READY_OK === undefined ? checkOk("ready") : process.env.READY_OK === "true",
    smokeFailed: state.smoke ? !state.smoke.passed : false,
    targetVerificationFailed: state.smoke?.verificationFailed ?? false,
  };

  const decision = auto ? canAutoRollback(context) : canManualRollback(context);
  if (!decision.allowed) {
    updateState(tag, sha, {
      rollback: { attempted: false, status: "blocked", reason: decision.reason },
    });
    console.error(`[release:rollback] blocked: ${decision.reason}`);
    process.exit(1);
  }

  const targetId = targetArg === "previous" ? state.deployment?.previousId : targetArg;
  if (!targetId) {
    updateState(tag, sha, {
      rollback: { attempted: false, status: "blocked", reason: "no previous deployment" },
    });
    console.error("[release:rollback] no previous READY deployment recorded");
    process.exit(1);
  }

  const expectedCurrentId = expectedRollbackCurrentTarget({
    snapshot: state.deployment,
    auto,
    target: targetArg,
  });
  if (!expectedCurrentId) {
    throw new Error(
      "Release state has no usable active-target snapshot; unverified or legacy state requires an explicit manual target and live target reconciliation",
    );
  }
  assertRollbackTargetIsDifferent(targetId, expectedCurrentId);

  let vercelClient: ReturnType<typeof createVercelApiClient> | undefined;
  let projectId: string | undefined;
  let hosts: string[] = [];
  if (!dryRun) {
    const token = process.env.VERCEL_TOKEN;
    projectId = process.env.VERCEL_PROJECT_ID;
    const teamId = process.env.VERCEL_ORG_ID ?? "";
    if (!token || !projectId) {
      throw new Error("VERCEL_TOKEN and VERCEL_PROJECT_ID are required");
    }
    hosts = expectedProductionHosts(
      process.env.APP_URL ?? process.env.PROD_APP_URL,
      process.env.NEXT_PUBLIC_APP_URL ?? process.env.PROD_NEXT_PUBLIC_APP_URL,
    );
    if (!hosts.length) throw new Error("A production hostname is required to verify rollback");
    vercelClient = createVercelApiClient(projectId, teamId, token);
    const project = await vercelClient.getProject();
    const settings = evaluateProductionSettings(project);
    if (!settings.ok) {
      throw new Error(
        `Production project settings are not rollback-safe: ${settings.failures.join("; ")}`,
      );
    }
  }

  const fence = await openDeliveryClaimFence();
  let freezeTouched = false;
  let restoreFreeze = false;
  let rollbackFailureReason: string | undefined;
  let generation: string | null = null;
  try {
    const claimProblem = deliveryClaimRollbackProblem(fence.count);
    if (claimProblem) {
      updateState(tag, sha, {
        rollback: { attempted: false, status: "blocked", reason: claimProblem },
      });
      throw new Error(claimProblem);
    }
    const unknownProblem = unknownRollbackProblem(fence.was);
    if (unknownProblem) {
      updateState(tag, sha, {
        rollback: { attempted: false, status: "blocked", reason: unknownProblem },
      });
      throw new Error(unknownProblem);
    }

    if (!dryRun) {
      if (!vercelClient || !projectId) {
        throw new Error("Vercel client configuration is required for a real rollback");
      }
      await verifyRollbackCurrentTarget({
        client: vercelClient,
        projectId,
        expectedCurrentId,
        expectedCurrentSha:
          state.deployment?.status === "promoting"
            ? (state.deployment.sha ?? state.sha)
            : undefined,
      });
    }

    if (dryRun) {
      console.log(`[release:rollback] dry-run: would promote ${targetId}`);
      return;
    }
    if (!vercelClient || !projectId) {
      throw new Error("Vercel client configuration is required for a real rollback");
    }

    // Freeze new claims on the still-serving build before promotion. The lock
    // makes queued claim transactions wait; they read the freeze on release.
    generation = randomUUID();
    const freeze: DeliveryFreezeState = {
      frozen: true,
      generation,
      target: targetId,
      status: "unknown",
    };
    await fence.setFreeze(freeze);
    freezeTouched = true;
    // Record the intended target before the request; a hard interruption must
    // still leave an unknown outcome the operator can reconcile.
    updateState(tag, sha, {
      rollback: { attempted: true, status: "unknown", target: targetId, generation },
    });

    let verified: Awaited<ReturnType<typeof rollbackAndVerifyProductionTarget>>;
    try {
      verified = await rollbackAndVerifyProductionTarget({
        client: vercelClient,
        projectId,
        targetId,
        expectedCurrentId,
        expectedHosts: hosts,
      });
    } catch (error) {
      rollbackFailureReason = error instanceof Error ? error.message : String(error);
      if (error instanceof VercelRollbackNotAppliedError) {
        // A read/validation failure happened before the mutating request; the
        // previous freeze is safe to restore if our generation is still current.
        restoreFreeze = true;
        updateState(tag, sha, {
          rollback: {
            attempted: true,
            status: "failed",
            target: targetId,
            generation,
            reason: rollbackFailureReason,
          },
        });
      } else {
        // Do not automatically retry a potentially accepted mutation. Keep the
        // generation frozen until an operator reconciles target and aliases.
        updateState(tag, sha, {
          deployment: {
            ...(state.deployment ?? {}),
            reconciliation: {
              attempted: false,
              status: "quarantined",
              detail:
                rollbackFailureReason ??
                "rollback verification failed; manual reconciliation required",
            },
          },
          rollback: { attempted: true, status: "unknown", target: targetId, generation },
        });
      }
      throw error;
    }

    await fence.setFreeze({ ...freeze, status: "promoted" });
    if (verified.autoAssignCustomDomains === true) {
      console.warn(
        "[release:rollback] autoAssignCustomDomains is enabled; verify Vercel production-branch auto-deploy behavior before the next production push. This workflow does not change the project setting.",
      );
    }
    updateState(tag, sha, {
      rollback: {
        attempted: true,
        status: "verified",
        target: targetId,
        testedSha: verified.sha,
        verifiedAliases: verified.aliases,
        autoAssignCustomDomainsBefore: verified.autoAssignCustomDomainsBefore,
        autoAssignCustomDomainsAfter: verified.autoAssignCustomDomains,
        generation,
      },
    });
    const output = process.env.GITHUB_OUTPUT;
    if (output) {
      const fs = await import("node:fs");
      fs.appendFileSync(
        output,
        `rollback_target_id=${targetId}\nrollback_tested_sha=${verified.sha}\nrollback_aliases=${verified.aliases.join(",")}\n`,
      );
    }
    console.log(
      `[release:rollback] verified ${targetId} (${verified.sha}) serving ${hosts.join(", ")}; delivery claims are frozen (generation ${generation}) until a claim-aware build is live; run smoke again`,
    );
  } finally {
    // A failed precondition did not send the mutation: restore the previous
    // freeze only if this rollback's generation is still current. An unknown
    // outcome or verified rollback keeps the freeze until a claim-aware build is live.
    if (freezeTouched && restoreFreeze) {
      let freezeRestored = false;
      let frozenGeneration: string | null = generation;
      try {
        const current = await fence.readFreeze();
        if (current.generation === generation) {
          await fence.setFreeze(fence.was);
          freezeRestored = true;
        } else {
          frozenGeneration = current.generation;
        }
      } catch {
        // Report the remaining freeze below; do not hide a failed restore.
      }
      updateState(tag, sha, {
        rollback: {
          attempted: true,
          status: "failed",
          target: targetId,
          reason: rollbackFailureReason,
          generation,
          freezeRestored,
          frozenGeneration: freezeRestored ? null : frozenGeneration,
        },
      });
      if (!freezeRestored) {
        console.error(
          `[release:rollback] delivery freeze remains for generation ${frozenGeneration ?? generation}; verify and thaw it`,
        );
      }
    }
    await fence.release();
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((error) => {
    console.error("[release:rollback] error:", error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
