"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createHash } from "node:crypto";
import { getCurrentUser } from "@/modules/auth/service";
import { can } from "@/modules/auth/permissions";
import {
  acceptDisclaimer,
  goLive,
  readSetupState,
  recordConfigurationReviewed,
  recordEditorsReviewed,
} from "@/modules/setup/wizard";

/**
 * Setup wizard actions (ISS-131).
 *
 * All four steps are optional and resumable. Nothing here refuses to proceed
 * because the legal content is incomplete — the only hard requirements are
 * authorization (you must be the owner) and, for GO LIVE, that the operator was
 * shown the warnings. The owner's direction was explicit: provide the tools,
 * warn clearly, and let them choose.
 */

function requireOwner(actor: Awaited<ReturnType<typeof getCurrentUser>>) {
  if (!actor || !can(actor.role, "legal:manage")) throw new Error("Forbidden");
  return actor;
}

/**
 * IP hash, not IP. The acceptance record needs to be attributable to a request
 * without the repository becoming a second store of personal data; a salted
 * hash is enough to notice "two different origins accepted the same version",
 * which is the only question worth asking of it.
 */
async function requestIpHash(): Promise<string | null> {
  const store = await headers();
  const forwarded = store.get("x-forwarded-for")?.split(",")[0]?.trim();
  const ip = forwarded || store.get("x-real-ip");
  if (!ip) return null;
  const salt = process.env.SETUP_AUDIT_SALT ?? "setup-audit";
  return createHash("sha256").update(`${salt}:${ip}`).digest("hex");
}

export async function acceptDisclaimerAction(formData: FormData): Promise<void> {
  const locale = String(formData.get("locale") ?? "en");
  const actor = requireOwner(await getCurrentUser());

  await acceptDisclaimer({ actorUserId: actor.id, ipHash: await requestIpHash() });
  revalidatePath(`/${locale}/admin/setup`);
  redirect(`/${locale}/admin/setup?step=legal`);
}

export async function reviewEditorsAction(formData: FormData): Promise<void> {
  const locale = String(formData.get("locale") ?? "en");
  const actor = requireOwner(await getCurrentUser());

  await recordEditorsReviewed({ actorUserId: actor.id });
  revalidatePath(`/${locale}/admin/setup`);
  redirect(`/${locale}/admin/setup?step=configuration`);
}

/**
 * ISS-182: the operator confirms they reviewed the config-var-seeded defaults.
 * The counts are persisted so the audit trail shows what was actually on screen.
 */
export async function reviewConfigurationAction(formData: FormData): Promise<void> {
  const locale = String(formData.get("locale") ?? "en");
  const actor = requireOwner(await getCurrentUser());

  const state = await readSetupState();
  await recordConfigurationReviewed({
    actorUserId: actor.id,
    fromEnvironment: state.configuration.fromEnvironment,
    fromAdmin: state.configuration.fromAdmin,
  });
  revalidatePath(`/${locale}/admin/setup`);
  redirect(`/${locale}/admin/setup?step=live`);
}

/**
 * GO LIVE. No readiness check gates this call: the warnings were rendered on
 * the page the operator just submitted, and they are persisted with the audit
 * row so "went live with unresolved warnings" stays visible afterwards.
 */
export async function goLiveAction(formData: FormData): Promise<void> {
  const locale = String(formData.get("locale") ?? "en");
  const actor = requireOwner(await getCurrentUser());

  await goLive({ actor, actorUserId: actor.id });
  revalidatePath(`/${locale}/admin/setup`);
  revalidatePath(`/${locale}/admin/compliance`);
  revalidatePath("/[locale]", "layout");
  redirect(`/${locale}/admin/setup?step=done`);
}
