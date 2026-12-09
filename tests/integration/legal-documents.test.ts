import React from "react";
import { randomUUID } from "node:crypto";
import { renderToStaticMarkup } from "react-dom/server";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { and, count, eq, inArray, sql } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";
import { isReferencedRowViolation, postgresError } from "../helpers/postgres-error";
import { db, type DrizzleTx } from "@/infrastructure/db/client";
import * as schema from "@/infrastructure/db/schema";
import {
  legalSettings,
  legalDocuments,
  legalDocumentVersions,
  products,
  users,
} from "@/infrastructure/db/schema";
import { seedLegalDefaults } from "@/modules/compliance/seed";
import { readLegalBundle } from "@/modules/compliance/repository";
import { needsDraftBanner } from "@/modules/compliance/bundle";
import { statutoryIdentityState } from "@/modules/compliance/identity";
import { StatutoryIdentity } from "@/components/compliance/statutory-identity";
import { getCurrentLegalVersions } from "@/modules/compliance/versions";
import { evaluateCompliance } from "@/modules/compliance/readiness";
import { LegalDocumentView } from "@/components/sections/legal-document-view";

/** Real PostgreSQL throughout. Rollback preserves all pre-existing legal data,
 * and cleans up immutable snapshots without disabling their mutation guards. */
async function rollbackTest(run: (tx: DrizzleTx) => Promise<void>) {
  const rollback = new Error("test transaction rollback");
  try {
    await db.transaction(async (tx) => {
      await run(tx);
      throw rollback;
    });
  } catch (error) {
    if (error !== rollback) throw error;
  }
}
const privacy = and(
  eq(legalDocuments.documentKey, "privacy"),
  eq(legalDocuments.pack, "base"),
  eq(legalDocuments.locale, "en"),
);

async function seedAndReadPrivacy(tx: DrizzleTx) {
  await seedLegalDefaults(tx);
  const [document] = await tx.select().from(legalDocuments).where(privacy);
  expect(document).toBeDefined();
  return document!;
}

describe("Integration: legal documents (LEG-AC-01/07/08/09)", () => {
  it("seeds twice without overwriting owner edits or touching accounts/commerce", async () =>
    rollbackTest(async (tx) => {
      const beforeUsers = await tx.select({ count: count() }).from(users);
      const beforeProducts = await tx.select({ count: count() }).from(products);
      const document = await seedAndReadPrivacy(tx);
      const editedAt = new Date("2026-11-29T09:12:00Z");
      await tx
        .update(legalDocuments)
        .set({ title: "Owner-edited title", version: 3, updatedAt: editedAt })
        .where(eq(legalDocuments.id, document.id));
      await tx
        .update(legalSettings)
        .set({ legalName: "Owner-edited merchant", complianceMode: "live", updatedAt: editedAt })
        .where(eq(legalSettings.id, 1));
      const beforeCount = await tx.select({ count: count() }).from(legalDocuments);
      expect(await seedLegalDefaults(tx)).toEqual({ settingsInserted: 0, documentsInserted: 0 });
      expect(await tx.select({ count: count() }).from(legalDocuments)).toEqual(beforeCount);
      const [after] = await tx
        .select()
        .from(legalDocuments)
        .where(eq(legalDocuments.id, document.id));
      expect(after).toMatchObject({ title: "Owner-edited title", version: 3, updatedAt: editedAt });
      const [settings] = await tx.select().from(legalSettings);
      expect(settings).toMatchObject({
        legalName: "Owner-edited merchant",
        complianceMode: "live",
        updatedAt: editedAt,
      });
      expect(await tx.select({ count: count() }).from(users)).toEqual(beforeUsers);
      expect(await tx.select({ count: count() }).from(products)).toEqual(beforeProducts);
      const [seedCount] = await tx
        .select({ count: count() })
        .from(legalDocuments)
        .where(
          and(eq(legalDocuments.pack, "base"), inArray(legalDocuments.locale, ["en", "es-MX"])),
        );
      expect(seedCount?.count).toBe(14);
    }));

  it("enforces the singleton and document key/pack/locale uniqueness in PostgreSQL", async () =>
    rollbackTest(async (tx) => {
      const document = await seedAndReadPrivacy(tx);
      await expect(
        tx.transaction((nested) => nested.insert(legalSettings).values({ id: 2 })),
      ).rejects.toSatisfy((error) => postgresError(error).code === "23514");
      await expect(
        tx.transaction((nested) => nested.insert(legalSettings).values({ id: 1 })),
      ).rejects.toSatisfy((error) => postgresError(error).code === "23505");
      const { id: _id, ...duplicate } = document;
      await expect(
        tx.transaction((nested) => nested.insert(legalDocuments).values(duplicate)),
      ).rejects.toSatisfy((error) => postgresError(error).code === "23505");
    }));

  it("rejects invalid state, version and JSON shapes at the database boundary", async () =>
    rollbackTest(async (tx) => {
      await seedAndReadPrivacy(tx);
      for (const statement of [
        sql`update legal_settings set compliance_mode = 'invalid' where id = 1`,
        sql`update legal_settings set jurisdiction_packs = '{}'::jsonb where id = 1`,
        sql`update legal_documents set version = 0 where document_key = 'privacy'`,
        sql`update legal_documents set status = 'invalid' where document_key = 'privacy'`,
        sql`update legal_documents set sections = '{}'::jsonb where document_key = 'privacy'`,
      ]) {
        await expect(tx.transaction((nested) => nested.execute(statement))).rejects.toSatisfy(
          (error) => postgresError(error).code === "23514",
        );
      }
    }));

  it("allows snapshot inserts but rejects update, delete, truncate, duplicate versions and parent deletion", async () =>
    rollbackTest(async (tx) => {
      const document = await seedAndReadPrivacy(tx);
      const value = {
        documentId: document.id,
        version: 50,
        status: "published" as const,
        title: "Published snapshot",
        summary: document.summary,
        sections: document.sections,
      };
      const [version] = await tx.insert(legalDocumentVersions).values(value).returning();
      expect(version).toBeDefined();
      await expect(
        tx.transaction((nested) =>
          nested
            .update(legalDocumentVersions)
            .set({ title: "tampered" })
            .where(eq(legalDocumentVersions.id, version!.id)),
        ),
      ).rejects.toSatisfy((error) => /append-only/.test(postgresError(error).message ?? ""));
      await expect(
        tx.transaction((nested) =>
          nested.delete(legalDocumentVersions).where(eq(legalDocumentVersions.id, version!.id)),
        ),
      ).rejects.toSatisfy((error) => /append-only/.test(postgresError(error).message ?? ""));
      await expect(
        tx.transaction((nested) => nested.execute(sql`truncate table legal_document_versions`)),
      ).rejects.toSatisfy((error) => /append-only/.test(postgresError(error).message ?? ""));
      await expect(
        tx.transaction((nested) => nested.insert(legalDocumentVersions).values(value)),
      ).rejects.toSatisfy((error) => postgresError(error).code === "23505");
      await expect(
        tx.transaction((nested) =>
          nested.delete(legalDocuments).where(eq(legalDocuments.id, document.id)),
        ),
      ).rejects.toSatisfy(isReferencedRowViolation);
      const [unchanged] = await tx
        .select()
        .from(legalDocumentVersions)
        .where(eq(legalDocumentVersions.id, version!.id));
      expect(unchanged?.title).toBe("Published snapshot");
    }));

  it("renders a database override with resolved identity, version and document date", async () =>
    rollbackTest(async (tx) => {
      const document = await seedAndReadPrivacy(tx);
      await tx
        .update(legalSettings)
        .set({
          complianceMode: "live",
          legalName: "Seaside Merchant",
          addressLine1: "45 Coastal Road",
          phone: "+52 638 123 4567",
          contactEmail: "help@merchant.test",
          privacyEmail: "privacy@merchant.test",
        })
        .where(eq(legalSettings.id, 1));
      const [reviewer] = await tx
        .insert(users)
        .values({ email: `legal-render-${randomUUID()}@merchant.test`, role: "owner" })
        .returning();
      const [published] = await tx
        .update(legalDocuments)
        .set({
          reviewedBy: reviewer!.id,
          lastReviewedAt: new Date("2026-11-28T10:30:00Z"),
          title: "Published privacy notice",
          status: "published",
          version: 5,
          updatedAt: new Date("2026-11-28T10:30:00Z"),
          sections: [
            {
              id: "identity",
              title: "Merchant",
              body: "{{legalName}} | {{address}} | {{phone}} | {{contactEmail}} | {{privacyEmail}}",
            },
          ],
        })
        .where(eq(legalDocuments.id, document.id))
        .returning();
      await tx.insert(legalDocumentVersions).values({
        documentId: document.id,
        version: published!.version,
        status: "published",
        title: published!.title,
        summary: published!.summary,
        sections: published!.sections,
        reviewedBy: reviewer!.id,
        reviewedAt: published!.lastReviewedAt,
      });
      const bundle = await readLegalBundle("en", tx);
      expect(bundle.databaseAvailable).toBe(true);
      expect(bundle.documents.privacy.source).toBe("database");
      const html = renderToStaticMarkup(
        React.createElement(LegalDocumentView, {
          bundle,
          documentKey: "privacy",
          labels: {
            lastUpdated: "Last updated",
            onThisPage: "On this page",
            version: "Version",
            draftNotice: "Draft",
            draftExplanation: "Review required",
          },
        }),
      );
      expect(html).toContain("Published privacy notice");
      expect(html).toContain(
        "Seaside Merchant | 45 Coastal Road | +52 638 123 4567 | help@merchant.test | privacy@merchant.test",
      );
      expect(html).toContain('dateTime="2026-11-28T10:30:00.000Z"');
      expect(html).toContain("base/privacy/en@5");
      expect(html).not.toContain("{{");
      expect(html).not.toContain('data-testid="legal-draft-banner"');
      await tx
        .update(legalDocuments)
        .set({ title: "Unreviewed direct database edit" })
        .where(eq(legalDocuments.id, document.id));
      const protectedBundle = await readLegalBundle("en", tx);
      expect(protectedBundle.documents.privacy).toMatchObject({
        title: "Published privacy notice",
        publicationMismatch: true,
        publishedSnapshot: true,
      });
      expect(needsDraftBanner(protectedBundle, protectedBundle.documents.privacy)).toBe(true);
      expect(
        evaluateCompliance(protectedBundle).checks.find(
          (check) => check.check === "legal-privacy-publication",
        )?.status,
      ).toBe("fail");
      await tx.update(legalSettings).set({ complianceMode: "demo" }).where(eq(legalSettings.id, 1));
      const demo = await readLegalBundle("en", tx);
      expect(needsDraftBanner(demo, demo.documents.privacy)).toBe(true);
      expect((await readLegalBundle("es-MX", tx)).documents.privacy.title).toBe(
        "Aviso de Privacidad",
      );
    }));

  it("retains the published snapshot, not an in-progress draft, in live mode", async () =>
    rollbackTest(async (tx) => {
      const document = await seedAndReadPrivacy(tx);
      await tx.insert(legalDocumentVersions).values({
        documentId: document.id,
        version: 5,
        status: "published",
        title: "Previously published",
        summary: document.summary,
        sections: document.sections,
        reviewedAt: new Date("2026-11-20T12:00:00Z"),
        reviewedBy: randomUUID(),
      });
      await tx
        .update(legalDocuments)
        .set({ title: "SECRET DRAFT EDIT", version: 6, status: "draft" })
        .where(eq(legalDocuments.id, document.id));
      await tx.update(legalSettings).set({ complianceMode: "live" }).where(eq(legalSettings.id, 1));
      const bundle = await readLegalBundle("en", tx);
      expect(bundle.documents.privacy.title).toBe("Previously published");
      expect(getCurrentLegalVersions(bundle).privacy).toBe("base/privacy/en@5");
      expect(needsDraftBanner(bundle, bundle.documents.privacy)).toBe(false);
      // Another seeded draft with no history remains a visibly marked fallback.
      expect(bundle.documents.terms.source).toBe("fallback");
    }));

  it("reads an empty real schema as draft defaults without inventing publication", async () =>
    rollbackTest(async (tx) => {
      // Temporary empty copies of the canonical tables shadow populated fixtures.
      // No application query is mocked; no existing data is deleted.
      await tx.execute(
        sql`create temporary table legal_settings (like public.legal_settings including all) on commit drop`,
      );
      await tx.execute(
        sql`create temporary table legal_documents (like public.legal_documents including all) on commit drop`,
      );
      await tx.execute(
        sql`create temporary table legal_document_versions (like public.legal_document_versions including all) on commit drop`,
      );
      const bundle = await readLegalBundle("en", tx);
      expect(bundle.databaseAvailable).toBe(true);
      expect(
        Object.values(bundle.documents).every(
          (document) => document.source === "fallback" && document.status === "draft",
        ),
      ).toBe(true);
      expect(evaluateCompliance(bundle).ready).toBe(false);
    }));

  it("falls back on a real unavailable database without presenting it as release-ready", async () => {
    const unavailable = postgres({
      host: "127.0.0.1",
      port: 1,
      database: "unavailable",
      connect_timeout: 1,
      max: 1,
    });
    await readLegalBundle("en"); // Reset outage diagnostic after a successful real read.
    const warn = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
    const legalOutageWarnings = () =>
      warn.mock.calls.filter(([chunk]) => {
        const line = String(chunk);
        return line.includes('"scope":"legal"') && line.includes("Database content unavailable");
      }).length;
    try {
      const bundle = await readLegalBundle("es-MX", drizzle(unavailable, { schema }));
      await readLegalBundle("en", drizzle(unavailable, { schema }));
      await readLegalBundle("es-MX", drizzle(unavailable, { schema }));
      expect(legalOutageWarnings()).toBe(1);
      const state = statutoryIdentityState(bundle);
      expect(state).toMatchObject({ visible: true, unavailable: true });
      const html = renderToStaticMarkup(
        React.createElement(StatutoryIdentity, {
          identity: state.identity,
          label: "Merchant identity unavailable",
          pending: "Information pending",
          unavailableNotice: "New checkout unavailable",
        }),
      );
      expect(html).toContain('data-testid="legal-identity-unavailable"');
      expect(html).toContain("Information pending");
      expect(html).not.toContain("Commerce Starter");
      await readLegalBundle("en");
      await readLegalBundle("en", drizzle(unavailable, { schema }));
      expect(legalOutageWarnings()).toBe(2);
      expect(bundle.databaseAvailable).toBe(false);
      expect(bundle.documents.refunds.title).toContain("Reembolsos");
      expect(needsDraftBanner(bundle, bundle.documents.refunds)).toBe(true);
      expect(evaluateCompliance(bundle).canRelease).toBe(false);
    } finally {
      warn.mockRestore();
      await unavailable.end({ timeout: 1 });
    }
  });
});
