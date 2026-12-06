/**
 * First-run setup wizard state (ISS-131).
 *
 * The wizard guides an operator from a fresh install to a live storefront. It
 * never blocks: every step can be completed, skipped, or returned to, and the
 * GO LIVE confirmation warns about remaining readiness problems without
 * refusing to proceed.
 *
 * Why it does not enforce anything: any hard gate can be satisfied by pasting
 * arbitrary text into the legal editors, so a block would protect nobody while
 * breaking legitimate preview deployments. The owner's instruction was to
 * provide the tools, warn clearly, and let them go live whenever they choose.
 *
 * What it does instead: it records what happened. Step 1 (ownership) is
 * observable from the users table, step 2 (disclaimer) is an append-only audit
 * row carrying the disclaimer version, and step 3/4 record that the operator
 * was shown the editors and the warnings. That makes a "completed" wizard a
 * statement of fact rather than a checkbox.
 */
import "server-only";
import { desc, eq } from "drizzle-orm";
import { db, type Database } from "@/infrastructure/db/client";
import { adminAuditLog } from "@/infrastructure/db/schema";
import { countActiveOwners } from "@/modules/authorization/owner-governance";
import { LEGAL_DISCLAIMER } from "@/config/legal-disclaimer";
import { saveLegalJurisdiction } from "@/modules/compliance/editor";
import { readComplianceReport } from "@/modules/compliance/repository";
import { legalSettings } from "@/infrastructure/db/schema";
import { ADMIN_SETTINGS } from "@/modules/settings/registry";
import { getResolvedSettings } from "@/modules/settings/service";

/** Audit actions this wizard owns. Not reused anywhere else. */
export const SETUP_AUDIT = {
  disclaimerAccepted: "setup.disclaimer_accepted",
  editorsReviewed: "setup.legal_editors_reviewed",
  configurationReviewed: "setup.configuration_reviewed",
  wentLive: "setup.went_live",
} as const;

export const SETUP_ENTITY = "setup";

export interface SetupStepState {
  /** Stable id, used for anchors and test ids. */
  id: "ownership" | "disclaimer" | "legal" | "configuration" | "live";
  title: string;
  complete: boolean;
  /** One line describing the current state; shown whether or not complete. */
  detail: string;
}

export interface SetupConfigurationReview {
  /** Human-readable summary of what the environment seeded. */
  detail: string;
  /** Editable settings whose current value came from the environment. */
  fromEnvironment: number;
  /** Admin-editable settings whose value an admin already changed. */
  fromAdmin: number;
  /** The headline switch an operator most often needs to decide about. */
  generatedDeliverablesEnabled: boolean;
}

async function readConfigurationReview(): Promise<SetupConfigurationReview> {
  try {
    const resolved = await getResolvedSettings();
    let fromEnvironment = 0;
    let fromAdmin = 0;
    for (const definition of ADMIN_SETTINGS) {
      const source = resolved.get(definition.key)?.source;
      if (source === "env") fromEnvironment += 1;
      if (source === "stored") fromAdmin += 1;
    }
    const generatedDeliverablesEnabled =
      resolved.get("module.generatedDeliverables")?.value === true;
    return {
      fromEnvironment,
      fromAdmin,
      generatedDeliverablesEnabled,
      detail:
        fromAdmin > 0
          ? `${fromAdmin} setting${fromAdmin === 1 ? "" : "s"} already set in admin, ${fromEnvironment} inherited from this deployment's config vars.`
          : `${fromEnvironment} setting${fromEnvironment === 1 ? "" : "s"} inherited from this deployment's config vars. Review them and change any that do not match your business.`,
    };
  } catch {
    // A failed read must not break the wizard; the step simply reports that the
    // configuration could not be read and remains pending.
    return {
      fromEnvironment: 0,
      fromAdmin: 0,
      generatedDeliverablesEnabled: false,
      detail: "Configuration could not be read right now. Check the database before going live.",
    };
  }
}

export interface SetupState {
  steps: SetupStepState[];
  /** True when every step is complete. Drives the admin nav hint. */
  complete: boolean;
  /** Version shown on screen and stored with the acceptance. */
  disclaimerVersion: string;
  /** True when the operator has accepted *this* version. */
  disclaimerAccepted: boolean;
  /** Readiness problems that the GO LIVE step must display. Never blocking. */
  warnings: string[];
  /** Current legal mode, or "unknown" when it could not be read. */
  mode: "demo" | "live" | "unknown";
  /** ISS-182: what the deployment's config vars seeded, for the review step. */
  configuration: SetupConfigurationReview;
}

interface AuditRow {
  action: string;
  after: Record<string, unknown> | null;
  createdAt: Date;
}

async function readSetupAudit(database: Database): Promise<AuditRow[]> {
  return database
    .select({
      action: adminAuditLog.action,
      after: adminAuditLog.after,
      createdAt: adminAuditLog.createdAt,
    })
    .from(adminAuditLog)
    // Scope by entity type only. Filtering by actor would make one operator's
    // acceptance invisible to a second operator on the same install, and the
    // acceptance belongs to the install, not to the person who clicked it.
    .where(eq(adminAuditLog.entityType, SETUP_ENTITY))
    .orderBy(desc(adminAuditLog.createdAt));
}

/**
 * An acceptance only counts if it names the version currently shipped. A
 * disclaimer edit therefore re-opens the step instead of leaving a stale
 * acceptance looking valid — that is the entire point of versioning it.
 */
export function acceptedCurrentDisclaimer(rows: AuditRow[]): boolean {
  return rows.some(
    (row) =>
      row.action === SETUP_AUDIT.disclaimerAccepted &&
      row.after?.version === LEGAL_DISCLAIMER.version,
  );
}

export async function readSetupState(database: Database = db): Promise<SetupState> {
  // Both the wizard page and `scripts/setup-state.ts` promise "a warning, not a
  // crash" when the database is unreachable. An unhandled rejection here would
  // break that promise in exactly the situation where an operator most needs
  // the answer, so a read failure degrades to the unknown-mode state.
  const [owners, audit] = await Promise.all([
    countActiveOwners(database).catch(() => 0),
    readSetupAudit(database).catch(() => [] as AuditRow[]),
  ]);

  let warnings: string[] = [];
  let mode: SetupState["mode"] = "unknown";
  try {
    // Both locales read in one snapshot. readComplianceReport already degrades
    // to "database unavailable" bundles on an outage rather than throwing, so
    // this branch is about a damaged schema, not a transient failure.
    const report = await readComplianceReport(database);
    const settings = await readLegalMode(database);
    mode = settings;
    warnings = report.checks
      .filter((check) => check.status === "fail")
      .map((check) => check.detail);
  } catch {
    // A damaged schema or an outage must not break the wizard page: the
    // operator needs to see that they cannot go live safely, not a 500.
    warnings = ["Legal content could not be read right now. Fix the database before going live."];
  }

  // ISS-182: the wizard reviews the configuration that the deployment's config
  // vars seeded. It is a review, not a gate: nothing here can block going live.
  const configuration = await readConfigurationReview();
  const configurationReviewed = audit.some((row) => row.action === SETUP_AUDIT.configurationReviewed);

  const disclaimerAccepted = acceptedCurrentDisclaimer(audit);
  const editorsReviewed = audit.some((row) => row.action === SETUP_AUDIT.editorsReviewed);
  const wentLive = audit.some((row) => row.action === SETUP_AUDIT.wentLive);

  const steps: SetupStepState[] = [
    {
      id: "ownership",
      title: "Take ownership",
      complete: owners > 0,
      detail:
        owners > 0
          ? "An owner account exists. Ownership can only be claimed once."
          : "Claim the owner account with the setup token from your environment.",
    },
    {
      id: "disclaimer",
      title: "Read our disclaimer",
      complete: disclaimerAccepted,
      detail: disclaimerAccepted
        ? `Accepted for version ${LEGAL_DISCLAIMER.version}.`
        : `Version ${LEGAL_DISCLAIMER.version} has not been accepted yet.`,
    },
    {
      id: "legal",
      title: "Review your legal documents",
      complete: editorsReviewed,
      detail: editorsReviewed
        ? "The editors were opened. You can keep editing at any time."
        : "Open the identity and document editors. Editing is optional but recommended.",
    },
    {
      id: "configuration",
      title: "Review your configuration",
      complete: configurationReviewed,
      detail: configuration.detail,
    },
    {
      id: "live",
      title: "Go live",
      complete: wentLive || mode === "live",
      detail:
        mode === "live"
          ? "Your store is live. Draft notices stay visible until you replace the draft copy."
          : "Go live when you are ready. You can do this later; nothing is blocked.",
    },
  ];

  return {
    steps,
    complete: steps.every((step) => step.complete),
    disclaimerVersion: LEGAL_DISCLAIMER.version,
    disclaimerAccepted,
    warnings,
    mode,
    configuration,
  };
}

/**
 * Record the disclaimer acceptance. Append-only, versioned, and idempotent per
 * version: re-accepting the same version inserts nothing new, because a
 * duplicate row would look like a second, later acceptance.
 */
export async function acceptDisclaimer(
  input: { actorUserId: string; ipHash: string | null },
  database: Database = db,
): Promise<void> {
  const rows = await readSetupAudit(database);
  if (acceptedCurrentDisclaimer(rows)) return;

  await database.insert(adminAuditLog).values({
    actorUserId: input.actorUserId,
    action: SETUP_AUDIT.disclaimerAccepted,
    entityType: SETUP_ENTITY,
    entityId: LEGAL_DISCLAIMER.version,
    after: {
      version: LEGAL_DISCLAIMER.version,
      ipHash: input.ipHash,
      // The exact wording is stored, not referenced: a later edit to the
      // disclaimer file must not silently rewrite what this operator agreed to.
      points: LEGAL_DISCLAIMER.points,
    },
  });
}

/** Step 3 is a visit, not a checkbox — we record that they were shown it. */
export async function recordEditorsReviewed(
  input: { actorUserId: string },
  database: Database = db,
): Promise<void> {
  const rows = await readSetupAudit(database);
  if (rows.some((row) => row.action === SETUP_AUDIT.editorsReviewed)) return;
  await database.insert(adminAuditLog).values({
    actorUserId: input.actorUserId,
    action: SETUP_AUDIT.editorsReviewed,
    entityType: SETUP_ENTITY,
    entityId: "legal-editors",
    after: { locales: ["en", "es-MX"] },
  });
}

/**
 * ISS-182: record that the operator reviewed the environment-seeded
 * configuration. Like the legal-editors step this is a statement of fact —
 * "the defaults were put in front of me" — not a gate on going live.
 */
export async function recordConfigurationReviewed(
  input: { actorUserId: string; fromEnvironment: number; fromAdmin: number },
  database: Database = db,
): Promise<void> {
  const rows = await readSetupAudit(database);
  if (rows.some((row) => row.action === SETUP_AUDIT.configurationReviewed)) return;
  await database.insert(adminAuditLog).values({
    actorUserId: input.actorUserId,
    action: SETUP_AUDIT.configurationReviewed,
    entityType: SETUP_ENTITY,
    entityId: "configuration",
    after: { fromEnvironment: input.fromEnvironment, fromAdmin: input.fromAdmin },
  });
}

/**
 * GO LIVE. Switches the readable mode to `live` and records every warning the
 * operator was shown — so "went live with three unresolved warnings" is
 * auditable afterwards, which is the only durable form of a warning.
 *
 * Deliberately does NOT consult readiness to decide whether to proceed. The
 * caller passes the warnings it displayed; this only persists the fact.
 */
export async function recordWentLive(
  input: {
    actorUserId: string;
    warnings: string[];
    /** True when the operator accepted despite warnings. */
    acknowledgedWarnings: boolean;
  },
  database: Database = db,
): Promise<void> {
  await database.insert(adminAuditLog).values({
    actorUserId: input.actorUserId,
    action: SETUP_AUDIT.wentLive,
    entityType: SETUP_ENTITY,
    entityId: "live",
    after: {
      warnings: input.warnings,
      warningCount: input.warnings.length,
      acknowledgedWarnings: input.acknowledgedWarnings,
    },
  });
}

/**
 * The mode is read directly rather than inferred from the readiness report: an
 * outage produces `databaseAvailable: false` bundles whose `mode` is a draft
 * default, and reporting that as the merchant's real mode would be wrong.
 * `unknown` is what the wizard shows in that case, and the GO LIVE step treats
 * it as "cannot confirm" rather than "not live".
 */
async function readLegalMode(database: Database): Promise<SetupState["mode"]> {
  try {
    const [row] = await database
      .select({ mode: legalSettings.complianceMode })
      .from(legalSettings)
      .where(eq(legalSettings.id, 1))
      .limit(1);
    return row?.mode ?? "demo";
  } catch {
    return "unknown";
  }
}

/**
 * The GO LIVE write itself.
 *
 * Deliberately routed through `saveLegalJurisdiction` rather than updating the
 * row here: that function already serializes on the settings row, checks the
 * revision, seeds absent jurisdiction drafts, writes the `legal.jurisdiction`
 * audit projection, and bumps the revision. A second write path would be a
 * second place for those invariants to drift.
 *
 * What this adds on top is the setup audit row: *that the operator was shown
 * the remaining warnings and proceeded anyway*. Readiness never decides
 * whether the call succeeds.
 */
export async function goLive(
  input: {
    actor: Parameters<typeof saveLegalJurisdiction>[0];
    actorUserId: string;
  },
  database: Database = db,
): Promise<{ warnings: string[] }> {
  const state = await readSetupState(database);

  // Re-read rather than trusting the caller's revision: the wizard page may
  // have been open while someone else edited settings in another tab.
  const [settings] = await database
    .select({ revision: legalSettings.revision, jurisdictionPacks: legalSettings.jurisdictionPacks })
    .from(legalSettings)
    .where(eq(legalSettings.id, 1))
    .limit(1);

  await saveLegalJurisdiction(
    input.actor,
    {
      expectedRevision: settings?.revision ?? 1,
      complianceMode: "live",
      jurisdictionPacks: (settings?.jurisdictionPacks ?? []).filter(
        (pack): pack is "mx" => pack === "mx",
      ),
    },
    database,
  );

  await recordWentLive(
    {
      actorUserId: input.actorUserId,
      warnings: state.warnings,
      acknowledgedWarnings: state.warnings.length > 0,
    },
    database,
  );

  return { warnings: state.warnings };
}
