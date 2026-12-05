import { createHash } from "node:crypto";
import { and, desc, eq, sql } from "drizzle-orm";
import { db, type Database, type DrizzleTx } from "@/infrastructure/db/client";
import {
  adminAuditLog,
  legalDocuments,
  legalDocumentVersions,
  legalSettings,
} from "@/infrastructure/db/schema";
import { assertCan } from "@/modules/auth/permissions";
import type { CurrentUser } from "@/modules/auth/service";
import { resolveLegalIdentity } from "./identity";
import { buildLegalBundle } from "./bundle";
import { evaluateCompliance } from "./readiness";
import { seedLegalDefaults } from "./seed";
import { LEGAL_IDENTITY_FIELDS } from "./types";
import {
  DocumentDraftSchema,
  DocumentPublishSchema,
  DocumentTransitionSchema,
  IdentityEditSchema,
  JurisdictionEditSchema,
  LegalEditError,
  invalidIdentityFields,
} from "./validation";

type Connection = Database | DrizzleTx;
type Actor = CurrentUser | null;
type DocumentRow = typeof legalDocuments.$inferSelect;

function requireOwner(actor: Actor): CurrentUser {
  assertCan(actor, "legal:manage");
  if (!actor) throw new Error("Forbidden");
  return actor;
}

function identityAudit(settings: typeof legalSettings.$inferSelect) {
  return {
    revision: settings.revision,
    ...Object.fromEntries(LEGAL_IDENTITY_FIELDS.map((key) => [key, settings[key]])),
  };
}

/** Hashes, identifiers and lifecycle metadata only: no titles, bodies or customer data. */
function documentAudit(document: DocumentRow) {
  return {
    documentKey: document.documentKey,
    pack: document.pack,
    locale: document.locale,
    version: document.version,
    status: document.status,
    reviewedBy: document.reviewedBy,
    reviewedAt: document.lastReviewedAt?.toISOString() ?? null,
    contentHash: createHash("sha256")
      .update(
        JSON.stringify({
          title: document.title,
          summary: document.summary,
          sections: document.sections,
        }),
      )
      .digest("hex"),
  };
}

async function audit(
  tx: DrizzleTx,
  actor: CurrentUser,
  action: string,
  entityType: string,
  entityId: string,
  before: Record<string, unknown> | null,
  after: Record<string, unknown>,
) {
  await tx
    .insert(adminAuditLog)
    .values({ actorUserId: actor.id, action, entityType, entityId, before, after });
}

async function lockedSettings(tx: DrizzleTx) {
  const [row] = await tx.select().from(legalSettings).where(eq(legalSettings.id, 1)).for("update");
  if (!row) throw new LegalEditError("not_found");
  return row;
}

async function lockedDocument(tx: DrizzleTx, documentId: string, expectedVersion: number) {
  const [row] = await tx
    .select()
    .from(legalDocuments)
    .where(eq(legalDocuments.id, documentId))
    .for("update");
  if (!row) throw new LegalEditError("not_found");
  if (row.version !== expectedVersion) throw new LegalEditError("conflict");
  return row;
}

export async function initializeLegal(actor: Actor, connection: Connection = db) {
  const owner = requireOwner(actor);
  return connection.transaction(async (tx) => {
    const counts = await seedLegalDefaults(tx);
    if (counts.settingsInserted || counts.documentsInserted) {
      await audit(tx, owner, "legal.initialize", "legal_settings", "1", null, counts);
    }
    return counts;
  });
}

export async function saveLegalIdentity(actor: Actor, raw: unknown, connection: Connection = db) {
  const owner = requireOwner(actor);
  const input = IdentityEditSchema.parse(raw);
  return connection.transaction(async (tx) => {
    const before = await lockedSettings(tx);
    if (before.revision !== input.expectedRevision) throw new LegalEditError("conflict");
    const invalid = invalidIdentityFields(
      resolveLegalIdentity(input.identity, {}, "live"),
      before.jurisdictionPacks,
    );
    if (invalid.length) throw new LegalEditError("invalid", invalid);
    const [after] = await tx
      .update(legalSettings)
      .set({
        ...input.identity,
        revision: sql`${legalSettings.revision} + 1`,
        updatedBy: owner.id,
        updatedAt: new Date(),
      })
      .where(eq(legalSettings.id, 1))
      .returning();
    await audit(
      tx,
      owner,
      "legal.identity",
      "legal_settings",
      "1",
      identityAudit(before),
      identityAudit(after!),
    );
    return after!;
  });
}

export async function saveLegalJurisdiction(
  actor: Actor,
  raw: unknown,
  connection: Connection = db,
) {
  const owner = requireOwner(actor);
  const input = JurisdictionEditSchema.parse(raw);
  return connection.transaction(async (tx) => {
    const before = await lockedSettings(tx);
    if (before.revision !== input.expectedRevision) throw new LegalEditError("conflict");
    // Enabling a pack inserts only absent drafts; disabling it never deletes content.
    if (input.jurisdictionPacks.includes("mx")) await seedLegalDefaults(tx, ["mx"]);
    const [after] = await tx
      .update(legalSettings)
      .set({
        complianceMode: input.complianceMode,
        jurisdictionPacks: input.jurisdictionPacks,
        revision: sql`${legalSettings.revision} + 1`,
        updatedBy: owner.id,
        updatedAt: new Date(),
      })
      .where(eq(legalSettings.id, 1))
      .returning();
    const projection = (row: typeof before) => ({
      revision: row.revision,
      complianceMode: row.complianceMode,
      jurisdictionPacks: row.jurisdictionPacks,
    });
    await audit(
      tx,
      owner,
      "legal.jurisdiction",
      "legal_settings",
      "1",
      projection(before),
      projection(after!),
    );
    return after!;
  });
}

export async function saveLegalDraft(actor: Actor, raw: unknown, connection: Connection = db) {
  const owner = requireOwner(actor);
  const input = DocumentDraftSchema.parse(raw);
  return connection.transaction(async (tx) => {
    await lockedSettings(tx);
    const before = await lockedDocument(tx, input.documentId, input.expectedVersion);
    if (before.status === "archived") throw new LegalEditError("invalid");
    const [after] = await tx
      .update(legalDocuments)
      .set({
        ...input.content,
        version: before.version + 1,
        status: "draft",
        lastReviewedAt: null,
        reviewedBy: null,
        updatedBy: owner.id,
        updatedAt: new Date(),
      })
      .where(eq(legalDocuments.id, before.id))
      .returning();
    await audit(
      tx,
      owner,
      "legal.draft",
      "legal_documents",
      before.id,
      documentAudit(before),
      documentAudit(after!),
    );
    return after!;
  });
}

export async function publishLegalDocument(
  actor: Actor,
  raw: unknown,
  connection: Connection = db,
) {
  const owner = requireOwner(actor);
  const input = DocumentPublishSchema.parse(raw);
  return connection.transaction(async (tx) => {
    const settings = await lockedSettings(tx);
    const before = await lockedDocument(tx, input.documentId, input.expectedVersion);
    if (before.status !== "draft") throw new LegalEditError("review_required");
    const now = new Date();
    const next = {
      ...before,
      version: before.version + 1,
      status: "published" as const,
      lastReviewedAt: now,
      reviewedBy: owner.id,
      updatedBy: owner.id,
      updatedAt: now,
    };
    const snapshot = {
      documentId: before.id,
      version: next.version,
      status: next.status,
      title: next.title,
      summary: next.summary,
      sections: next.sections,
      createdBy: owner.id,
      reviewedBy: owner.id,
      reviewedAt: now,
      createdAt: now,
    };
    // Validate the candidate, never the last public snapshot. All copy, token and
    // identity rules are the same pure evaluator used by the gate, even in demo.
    // Review of a disabled pack is allowed, but must meet that pack's requirements.
    const candidate = buildLegalBundle({
      locale: before.locale,
      settings: {
        ...settings,
        complianceMode: "live",
        jurisdictionPacks: before.pack === "mx" ? ["mx"] : [],
      },
      documents: [next],
      publishedVersions: [snapshot],
      databaseAvailable: true,
    });
    const failed = evaluateCompliance(candidate).checks.filter(
      (check) =>
        check.status === "fail" &&
        (["publication", "identity", "tokens", "copy"].some(
          (suffix) => check.check === `legal-${before.documentKey}-${suffix}`,
        ) ||
          ["legal-database", "legal-settings", "legal-packs", "legal-identity"].includes(
            check.check,
          )),
    );
    if (failed.length)
      throw new LegalEditError(
        "invalid",
        failed.map((check) => check.check),
      );
    const [after] = await tx
      .update(legalDocuments)
      .set({
        version: next.version,
        status: next.status,
        lastReviewedAt: now,
        reviewedBy: owner.id,
        updatedBy: owner.id,
        updatedAt: now,
      })
      .where(eq(legalDocuments.id, before.id))
      .returning();
    await tx.insert(legalDocumentVersions).values(snapshot);
    await audit(
      tx,
      owner,
      "legal.publish",
      "legal_documents",
      before.id,
      documentAudit(before),
      documentAudit(after!),
    );
    return after!;
  });
}

export async function archiveLegalDocument(
  actor: Actor,
  raw: unknown,
  connection: Connection = db,
) {
  const owner = requireOwner(actor);
  const input = DocumentTransitionSchema.parse(raw);
  return connection.transaction(async (tx) => {
    await lockedSettings(tx);
    const before = await lockedDocument(tx, input.documentId, input.expectedVersion);
    if (before.status === "archived") throw new LegalEditError("invalid");
    const [after] = await tx
      .update(legalDocuments)
      .set({
        version: before.version + 1,
        status: "archived",
        lastReviewedAt: null,
        reviewedBy: null,
        updatedBy: owner.id,
        updatedAt: new Date(),
      })
      .where(eq(legalDocuments.id, before.id))
      .returning();
    await recordArchiveBoundary(tx, after!, owner);
    await audit(
      tx,
      owner,
      "legal.archive",
      "legal_documents",
      before.id,
      documentAudit(before),
      documentAudit(after!),
    );
    return after!;
  });
}

/** Existing version-table status supports immutable withdrawal markers. This
 * prevents restore/save-draft from silently reviving a pre-archive publication. */
async function recordArchiveBoundary(tx: DrizzleTx, document: DocumentRow, owner: CurrentUser) {
  const [existing] = await tx
    .select()
    .from(legalDocumentVersions)
    .where(
      and(
        eq(legalDocumentVersions.documentId, document.id),
        eq(legalDocumentVersions.version, document.version),
      ),
    );
  if (existing) {
    if (existing.status !== "archived") throw new LegalEditError("invalid");
    return;
  }
  await tx.insert(legalDocumentVersions).values({
    documentId: document.id,
    version: document.version,
    status: "archived",
    title: document.title,
    summary: document.summary,
    sections: document.sections,
    createdBy: owner.id,
    reviewedBy: null,
    reviewedAt: null,
  });
}

export async function restoreLegalDocument(
  actor: Actor,
  raw: unknown,
  connection: Connection = db,
) {
  const owner = requireOwner(actor);
  const input = DocumentTransitionSchema.parse(raw);
  return connection.transaction(async (tx) => {
    await lockedSettings(tx);
    const before = await lockedDocument(tx, input.documentId, input.expectedVersion);
    if (before.status !== "archived") throw new LegalEditError("invalid");
    // Also record the boundary for archives made by an earlier owner editor.
    await recordArchiveBoundary(tx, before, owner);
    const [after] = await tx
      .update(legalDocuments)
      .set({
        version: before.version + 1,
        status: "draft",
        lastReviewedAt: null,
        reviewedBy: null,
        updatedBy: owner.id,
        updatedAt: new Date(),
      })
      .where(eq(legalDocuments.id, before.id))
      .returning();
    await audit(
      tx,
      owner,
      "legal.restore",
      "legal_documents",
      before.id,
      documentAudit(before),
      documentAudit(after!),
    );
    return after!;
  });
}

export async function readLegalEditor(
  actor: Actor,
  documentId?: string,
  connection: Connection = db,
) {
  requireOwner(actor);
  return connection.transaction(
    async (tx) => {
      const [settings] = await tx.select().from(legalSettings).where(eq(legalSettings.id, 1));
      const documents = await tx
        .select()
        .from(legalDocuments)
        .orderBy(legalDocuments.pack, desc(legalDocuments.locale), legalDocuments.documentKey);
      const history = documentId
        ? await tx
            .select()
            .from(legalDocumentVersions)
            .where(eq(legalDocumentVersions.documentId, documentId))
            .orderBy(desc(legalDocumentVersions.version))
        : [];
      return { settings: settings ?? null, documents, history };
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}
