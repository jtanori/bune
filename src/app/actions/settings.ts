"use server";

import { revalidatePath, revalidateTag } from "next/cache";
import { getCurrentUser } from "@/modules/auth/service";
import { HERO_PRODUCT_KEY, SETTINGS_CACHE_TAG } from "@/modules/settings/registry";
import { SettingsUpdateError, updateSettings } from "@/modules/settings/service";

/**
 * ISS-182: server action for the admin configuration screen and the setup
 * wizard. The actor is resolved from the session before any input is read, and
 * the capability check lives in `updateSettings` so every entry point shares
 * one authorization decision.
 */

export interface SettingsActionState {
  status: "idle" | "success" | "error";
  code?:
    | "saved"
    | "refresh_failed"
    | "conflict"
    | "invalid"
    | "forbidden"
    | "unknown_setting"
    | "unavailable";
  fields?: string[];
  changed?: string[];
}

export async function saveSettingsAction(
  _previous: SettingsActionState,
  form: FormData,
): Promise<SettingsActionState> {
  const actor = await getCurrentUser();

  // Form fields arrive flat. Two filters matter:
  //  - Next.js injects its own `$ACTION_*` fields into every action submission;
  //    treating one as a setting key would fail the whole save as "unknown".
  //  - Empty strings are omitted so "leave blank" never overwrites a stored
  //    value with an empty one.
  const changes: Record<string, string> = Object.create(null);
  for (const [key, value] of form.entries()) {
    if (typeof value !== "string") continue;
    if (key.startsWith("$ACTION") || key === "expectedHeroProductId") continue;
    if (value.trim().length === 0) continue;
    changes[key] = value;
  }

  const expected = form.get("expectedHeroProductId");
  // A hero save is independent from the rest of the Business tier. A missing
  // selection (e.g. an unavailable disabled option) is not a successful reset.
  if (
    (expected !== null || form.has(HERO_PRODUCT_KEY)) &&
    (form.getAll(HERO_PRODUCT_KEY).length !== 1 ||
      form.getAll("expectedHeroProductId").length !== 1 ||
      typeof expected !== "string" ||
      !changes[HERO_PRODUCT_KEY] ||
      Object.keys(changes).length !== 1)
  ) {
    return { status: "error", code: "invalid", fields: [HERO_PRODUCT_KEY] };
  }

  let changed: string[];
  try {
    const applied = await updateSettings({
      actor,
      changes,
      expectedHeroProductId: typeof expected === "string" ? expected : undefined,
    });
    changed = applied.map((entry) => entry.key);
  } catch (error) {
    if (error instanceof SettingsUpdateError) {
      return { status: "error", code: error.code, fields: error.fields };
    }
    // Never surface a database message: it can contain connection details.
    return { status: "error", code: "unavailable" };
  }

  try {
    revalidateTag(SETTINGS_CACHE_TAG, { expire: 0 });
    if (changed.includes(HERO_PRODUCT_KEY)) revalidatePath("/[locale]", "page");
    revalidatePath("/[locale]/admin/settings", "page");
    revalidatePath("/[locale]/admin/settings/configuration", "page");
    revalidatePath("/[locale]/admin/llm-costs", "page");
    revalidatePath("/[locale]/admin/setup", "page");
    return { status: "success", code: "saved", changed };
  } catch {
    // The transaction is committed. Don't tell the operator the write failed.
    return { status: "success", code: "refresh_failed", changed };
  }
}
