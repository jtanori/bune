"use server";

import { revalidatePath, revalidateTag } from "next/cache";
import { z } from "zod";
import { getCurrentUser, type CurrentUser } from "@/modules/auth/service";
import { assertCan } from "@/modules/auth/permissions";
import {
  archiveLegalDocument,
  initializeLegal,
  publishLegalDocument,
  restoreLegalDocument,
  saveLegalDraft,
  saveLegalIdentity,
  saveLegalJurisdiction,
} from "@/modules/compliance/editor";
import { LEGAL_IDENTITY_FIELDS } from "@/modules/compliance/types";
import { LegalEditError } from "@/modules/compliance/validation";

export interface LegalActionState {
  status: "idle" | "success" | "error";
  code?: "saved" | "conflict" | "invalid" | "not_found" | "review_required" | "unavailable";
  fields?: string[];
}

async function mutate(
  operation: (owner: CurrentUser) => Promise<unknown>,
): Promise<LegalActionState> {
  const actor = await getCurrentUser();
  assertCan(actor, "legal:manage"); // Session-derived role, before input parsing or legal data access.
  if (!actor) throw new Error("Forbidden");
  try {
    await operation(actor);
  } catch (error) {
    if (error instanceof LegalEditError)
      return { status: "error", code: error.code, fields: error.fields };
    if (error instanceof z.ZodError)
      return {
        status: "error",
        code: "invalid",
        fields: [...new Set(error.issues.map((issue) => issue.path.join(".")))],
      };
    if (error instanceof SyntaxError)
      return { status: "error", code: "invalid", fields: ["sections"] };
    // Never expose DB URLs, SQL, identity values or unpublished content.
    return { status: "error", code: "unavailable" };
  }
  revalidateTag("legal", { expire: 0 });
  revalidatePath("/[locale]/admin/settings/legal", "page");
  revalidatePath("/[locale]/admin/compliance", "page");
  return { status: "success", code: "saved" };
}

export async function initializeLegalAction(_previous: LegalActionState, _form: FormData) {
  return mutate((owner) => initializeLegal(owner));
}

export async function saveLegalIdentityAction(_previous: LegalActionState, form: FormData) {
  return mutate((owner) =>
    saveLegalIdentity(owner, {
      expectedRevision: Number(form.get("expectedRevision")),
      identity: Object.fromEntries(LEGAL_IDENTITY_FIELDS.map((key) => [key, form.get(key)])),
    }),
  );
}

export async function saveLegalJurisdictionAction(_previous: LegalActionState, form: FormData) {
  return mutate((owner) =>
    saveLegalJurisdiction(owner, {
      expectedRevision: Number(form.get("expectedRevision")),
      complianceMode: form.get("complianceMode"),
      jurisdictionPacks: form.get("mx") === "on" ? ["mx"] : [],
    }),
  );
}

export async function saveLegalDraftAction(_previous: LegalActionState, form: FormData) {
  return mutate((owner) =>
    saveLegalDraft(owner, {
      documentId: form.get("documentId"),
      expectedVersion: Number(form.get("expectedVersion")),
      content: {
        title: form.get("title"),
        summary: form.get("summary"),
        sections: JSON.parse(z.string().max(850000).parse(form.get("sections"))) as unknown,
      },
    }),
  );
}

export async function publishLegalDocumentAction(_previous: LegalActionState, form: FormData) {
  return mutate((owner) =>
    publishLegalDocument(owner, {
      documentId: form.get("documentId"),
      expectedVersion: Number(form.get("expectedVersion")),
      reviewed: form.get("reviewed") === "on",
    }),
  );
}

export async function archiveLegalDocumentAction(_previous: LegalActionState, form: FormData) {
  return mutate((owner) =>
    archiveLegalDocument(owner, {
      documentId: form.get("documentId"),
      expectedVersion: Number(form.get("expectedVersion")),
    }),
  );
}

export async function restoreLegalDocumentAction(_previous: LegalActionState, form: FormData) {
  return mutate((owner) =>
    restoreLegalDocument(owner, {
      documentId: form.get("documentId"),
      expectedVersion: Number(form.get("expectedVersion")),
    }),
  );
}
