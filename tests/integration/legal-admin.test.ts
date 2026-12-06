import { randomBytes, randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { postgresError } from "../helpers/postgres-error";
import { and, count, eq, inArray } from "drizzle-orm";
import { db, type DrizzleTx } from "@/infrastructure/db/client";
import {
  adminAuditLog,
  legalDocuments,
  legalDocumentVersions,
  legalSettings,
  sessions,
  users,
} from "@/infrastructure/db/schema";
import {
  archiveLegalDocument,
  initializeLegal,
  publishLegalDocument,
  readLegalEditor,
  restoreLegalDocument,
  saveLegalDraft,
  saveLegalIdentity,
  saveLegalJurisdiction,
} from "@/modules/compliance/editor";
import { seedLegalDefaults } from "@/modules/compliance/seed";
import { readLegalBundle, readComplianceReport } from "@/modules/compliance/repository";
import type { CurrentUser } from "@/modules/auth/service";
import { legalContentFixture, legalIdentityFixture } from "../helpers/legal-fixtures";

// A real database session is the actor source. importActual avoids the older
// admin-actions suite's auth mock in this repo's isolate:false test pool.
const { getUserForSessionToken } =
  await vi.importActual<typeof import("@/modules/auth/service")>("@/modules/auth/service");
const actors: Record<string, CurrentUser | null> = {};
const tokens: Record<string, string> = {};
const ids: string[] = [];

async function rollbackTest(run: (tx: DrizzleTx) => Promise<void>) {
  const marker = new Error("legal fixture rollback");
  try {
    await db.transaction(async (tx) => {
      await run(tx);
      throw marker;
    });
  } catch (error) {
    if (error !== marker) throw error;
  }
}
async function fixture(tx: DrizzleTx) {
  await seedLegalDefaults(tx);
  const [settings] = await tx.select().from(legalSettings).where(eq(legalSettings.id, 1));
  const [document] = await tx
    .select()
    .from(legalDocuments)
    .where(
      and(
        eq(legalDocuments.documentKey, "privacy"),
        eq(legalDocuments.pack, "base"),
        eq(legalDocuments.locale, "en"),
      ),
    );
  return { settings: settings!, document: document! };
}
const owner = () => actors.owner!;

beforeAll(async () => {
  for (const role of ["owner", "admin", "customer", "collaborator"]) {
    const [user] = await db
      .insert(users)
      .values({ email: `legal-${role}-${randomUUID()}@merchant.test`, role })
      .returning();
    ids.push(user!.id);
    const token = randomBytes(32).toString("hex");
    tokens[role] = token;
    await db
      .insert(sessions)
      .values({ userId: user!.id, token, expiresAt: new Date(Date.now() + 600000) });
    actors[role] = await getUserForSessionToken(token);
  }
  actors.anonymous = await getUserForSessionToken("forged-legal-session");
});
afterAll(async () => {
  if (ids.length) await db.delete(users).where(inArray(users.id, ids));
});

describe("ISS-126 real session owner-only access matrix", () => {
  it.each(["admin", "customer", "collaborator", "anonymous"])(
    "denies %s reads and every write before parsing input",
    async (role) => {
      const actor = actors[role] ?? null;
      await expect(readLegalEditor(actor)).rejects.toThrow("legal:manage");
      await expect(initializeLegal(actor)).rejects.toThrow("legal:manage");
      for (const mutate of [
        saveLegalIdentity,
        saveLegalJurisdiction,
        saveLegalDraft,
        publishLegalDocument,
        archiveLegalDocument,
        restoreLegalDocument,
      ]) {
        await expect(mutate(actor, { role: "owner", actorUserId: owner().id })).rejects.toThrow(
          "legal:manage",
        );
      }
    },
  );
  it("accepts an active owner session, but immediately observes demotion, inactivity and expiry", async () => {
    const actor = owner();
    expect(actor.role).toBe("owner");
    expect((await readLegalEditor(actor)).documents).toBeDefined();
    try {
      await db.update(users).set({ role: "admin" }).where(eq(users.id, actor.id));
      await expect(readLegalEditor(await getUserForSessionToken(tokens.owner!))).rejects.toThrow(
        "legal:manage",
      );
      await db.update(users).set({ role: "owner", isActive: false }).where(eq(users.id, actor.id));
      expect(await getUserForSessionToken(tokens.owner!)).toBeNull();
      await db.update(users).set({ isActive: true }).where(eq(users.id, actor.id));
      await db
        .update(sessions)
        .set({ expiresAt: new Date(0) })
        .where(eq(sessions.token, tokens.owner!));
      expect(await getUserForSessionToken(tokens.owner!)).toBeNull();
    } finally {
      await db.update(users).set({ role: "owner", isActive: true }).where(eq(users.id, actor.id));
      await db
        .update(sessions)
        .set({ expiresAt: new Date(Date.now() + 600000) })
        .where(eq(sessions.token, tokens.owner!));
    }
  });
});

describe("ISS-126 real PostgreSQL editing / audit / history", () => {
  it("persists identity with before/after, rejects invalid MX identity and stale settings without audit", async () =>
    rollbackTest(async (tx) => {
      const { settings } = await fixture(tx);
      const after = await saveLegalIdentity(
        owner(),
        { expectedRevision: settings.revision, identity: legalIdentityFixture },
        tx,
      );
      expect(after).toMatchObject({
        legalName: legalIdentityFixture.legalName,
        revision: settings.revision + 1,
        updatedBy: owner().id,
      });
      const [audit] = await tx
        .select()
        .from(adminAuditLog)
        .where(
          and(
            eq(adminAuditLog.actorUserId, owner().id),
            eq(adminAuditLog.action, "legal.identity"),
          ),
        );
      expect(audit?.before).toMatchObject({
        legalName: settings.legalName,
        revision: settings.revision,
      });
      expect(audit?.after).toMatchObject({
        legalName: legalIdentityFixture.legalName,
        revision: after.revision,
      });
      await expect(
        saveLegalIdentity(
          owner(),
          {
            expectedRevision: settings.revision,
            identity: { ...legalIdentityFixture, legalName: "stale overwrite" },
          },
          tx,
        ),
      ).rejects.toMatchObject({ code: "conflict" });
      const mx = await saveLegalJurisdiction(
        owner(),
        { expectedRevision: after.revision, jurisdictionPacks: ["mx"], complianceMode: "demo" },
        tx,
      );
      const beforeCount = await tx.select({ count: count() }).from(adminAuditLog);
      await expect(
        saveLegalIdentity(
          owner(),
          {
            expectedRevision: mx.revision,
            identity: { ...legalIdentityFixture, taxId: "", country: "US" },
          },
          tx,
        ),
      ).rejects.toMatchObject({ code: "invalid" });
      expect(await tx.select({ count: count() }).from(adminAuditLog)).toEqual(beforeCount);
    }));

  it("enables Spanish-primary MX drafts and restores base without deleting MX edits", async () =>
    rollbackTest(async (tx) => {
      const { settings } = await fixture(tx);
      const mx = await saveLegalJurisdiction(
        owner(),
        { expectedRevision: settings.revision, jurisdictionPacks: ["mx"], complianceMode: "demo" },
        tx,
      );
      const rows = await tx.select().from(legalDocuments).where(eq(legalDocuments.pack, "mx"));
      expect(rows).toHaveLength(10);
      expect(rows.every((row) => row.status === "draft")).toBe(true);
      const spanish = await readLegalBundle("es-MX", tx);
      expect(spanish.documents.privacy.title).toBe("Aviso de Privacidad Integral");
      expect(spanish.documents.privacy.pack).toBe("mx");
      const row = rows.find(
        (document) => document.documentKey === "privacy" && document.locale === "es-MX",
      )!;
      const draft = await saveLegalDraft(
        owner(),
        {
          documentId: row.id,
          expectedVersion: row.version,
          content: legalContentFixture("Mexico owner edit"),
        },
        tx,
      );
      const base = await saveLegalJurisdiction(
        owner(),
        { expectedRevision: mx.revision, jurisdictionPacks: [], complianceMode: "demo" },
        tx,
      );
      expect((await readLegalBundle("es-MX", tx)).documents.privacy.pack).toBe("base");
      await saveLegalJurisdiction(
        owner(),
        { expectedRevision: base.revision, jurisdictionPacks: ["mx"], complianceMode: "demo" },
        tx,
      );
      expect((await readLegalBundle("es-MX", tx)).documents.privacy.title).toBe(draft.title);
      expect(
        await tx.select().from(legalDocuments).where(eq(legalDocuments.pack, "mx")),
      ).toHaveLength(10);
    }));

  it("restores a pre-revision archive without reviving withdrawn history or altering immutable snapshots", async () =>
    rollbackTest(async (tx) => {
      const { document } = await fixture(tx);
      // Simulate the former archive implementation: version bumped, no marker.
      const [archived] = await tx
        .update(legalDocuments)
        .set({ status: "archived", version: document.version + 1 })
        .where(eq(legalDocuments.id, document.id))
        .returning();
      const restored = await restoreLegalDocument(
        owner(),
        { documentId: archived!.id, expectedVersion: archived!.version },
        tx,
      );
      expect(restored.status).toBe("draft");
      const history = (await readLegalEditor(owner(), restored.id, tx)).history;
      expect(history).toHaveLength(1);
      expect(history[0]).toMatchObject({ status: "archived", version: archived!.version });
      await expect(
        tx.transaction((nested) =>
          nested.delete(legalDocumentVersions).where(eq(legalDocumentVersions.id, history[0]!.id)),
        ),
      ).rejects.toSatisfy((error) => /append-only/.test(postgresError(error).message ?? ""));
    }));

  it("requires review, publishes an immutable snapshot, retains it during edits and archives without erasing history", async () =>
    rollbackTest(async (tx) => {
      const { settings, document } = await fixture(tx);
      const identity = await saveLegalIdentity(
        owner(),
        { expectedRevision: settings.revision, identity: legalIdentityFixture },
        tx,
      );
      await saveLegalJurisdiction(
        owner(),
        { expectedRevision: identity.revision, jurisdictionPacks: [], complianceMode: "live" },
        tx,
      );
      await expect(
        publishLegalDocument(
          owner(),
          { documentId: document.id, expectedVersion: document.version, reviewed: true },
          tx,
        ),
      ).rejects.toMatchObject({ code: "invalid" });
      const draft = await saveLegalDraft(
        owner(),
        {
          documentId: document.id,
          expectedVersion: document.version,
          content: legalContentFixture("First reviewed publication"),
        },
        tx,
      );
      expect(draft).toMatchObject({ status: "draft", lastReviewedAt: null, reviewedBy: null });
      expect((await readLegalBundle("en", tx)).documents.privacy.title).not.toBe(draft.title);
      await expect(
        publishLegalDocument(
          owner(),
          { documentId: draft.id, expectedVersion: draft.version, reviewed: false },
          tx,
        ),
      ).rejects.toThrow();
      const publication = await publishLegalDocument(
        owner(),
        { documentId: draft.id, expectedVersion: draft.version, reviewed: true },
        tx,
      );
      const publicBundle = await readLegalBundle("en", tx);
      expect(publicBundle.documents.privacy).toMatchObject({
        title: publication.title,
        status: "published",
        version: publication.version,
        publishedSnapshot: true,
      });
      const history = await tx
        .select()
        .from(legalDocumentVersions)
        .where(eq(legalDocumentVersions.documentId, draft.id));
      expect(history).toHaveLength(1);
      expect(history[0]).toMatchObject({
        version: publication.version,
        title: publication.title,
        reviewedBy: owner().id,
        createdBy: owner().id,
      });
      await expect(
        tx.transaction((nested) =>
          nested
            .update(legalDocumentVersions)
            .set({ title: "tamper" })
            .where(eq(legalDocumentVersions.documentId, draft.id)),
        ),
      ).rejects.toSatisfy((error) => /append-only/.test(postgresError(error).message ?? ""));
      const edited = await saveLegalDraft(
        owner(),
        {
          documentId: draft.id,
          expectedVersion: publication.version,
          content: legalContentFixture("PRIVATE UNSAVED PUBLICATION"),
        },
        tx,
      );
      expect((await readLegalBundle("en", tx)).documents.privacy.title).toBe(publication.title);
      await expect(
        saveLegalDraft(
          owner(),
          {
            documentId: draft.id,
            expectedVersion: publication.version,
            content: legalContentFixture("stale"),
          },
          tx,
        ),
      ).rejects.toMatchObject({ code: "conflict" });
      await expect(
        publishLegalDocument(
          owner(),
          { documentId: draft.id, expectedVersion: publication.version, reviewed: true },
          tx,
        ),
      ).rejects.toMatchObject({ code: "conflict" });
      const archived = await archiveLegalDocument(
        owner(),
        { documentId: draft.id, expectedVersion: edited.version },
        tx,
      );
      expect((await readLegalBundle("en", tx)).documents.privacy.source).toBe("fallback");
      const archivedHistory = (await readLegalEditor(owner(), draft.id, tx)).history;
      expect(archivedHistory).toHaveLength(2);
      expect(archivedHistory.map((entry) => entry.status)).toEqual(["archived", "published"]);
      await expect(
        saveLegalDraft(
          owner(),
          {
            documentId: draft.id,
            expectedVersion: archived.version,
            content: legalContentFixture(),
          },
          tx,
        ),
      ).rejects.toMatchObject({ code: "invalid" });
      const restored = await restoreLegalDocument(
        owner(),
        { documentId: draft.id, expectedVersion: archived.version },
        tx,
      );
      expect(restored).toMatchObject({
        status: "draft",
        version: archived.version + 1,
        lastReviewedAt: null,
        reviewedBy: null,
      });
      expect((await readLegalBundle("en", tx)).documents.privacy.source).toBe("fallback");
      await expect(
        restoreLegalDocument(
          owner(),
          { documentId: draft.id, expectedVersion: archived.version },
          tx,
        ),
      ).rejects.toMatchObject({ code: "conflict" });
      await expect(
        publishLegalDocument(
          owner(),
          { documentId: draft.id, expectedVersion: restored.version, reviewed: false },
          tx,
        ),
      ).rejects.toThrow();
      await publishLegalDocument(
        owner(),
        { documentId: draft.id, expectedVersion: restored.version, reviewed: true },
        tx,
      );
      expect((await readLegalBundle("en", tx)).documents.privacy.title).toBe(edited.title);
      expect((await readLegalEditor(owner(), draft.id, tx)).history).toHaveLength(3);
      const audit = await tx
        .select()
        .from(adminAuditLog)
        .where(eq(adminAuditLog.entityId, draft.id));
      // SQL result order is unspecified; the monotonic document version is
      // the ordering evidence, not heap/index scan order or transaction now().
      audit.sort((a, b) => Number(a.after?.version) - Number(b.after?.version));
      expect(audit.map((row) => row.action)).toEqual([
        "legal.draft",
        "legal.publish",
        "legal.draft",
        "legal.archive",
        "legal.restore",
        "legal.publish",
      ]);
      const serialized = JSON.stringify(audit);
      expect(serialized).not.toContain("First reviewed publication");
      expect(serialized).not.toContain("PRIVATE UNSAVED PUBLICATION");
      expect(serialized).not.toContain("Synthetic policy");
      expect(audit.every((row) => typeof row.after?.contentHash === "string")).toBe(true);
      expect((await readComplianceReport(tx)).canRelease).toBe(false);
    }));
});
