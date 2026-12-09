"use server";

import { revalidatePath, revalidateTag } from "next/cache";
import { getCurrentUser } from "@/modules/auth/service";
import { SETTINGS_CACHE_TAG } from "@/modules/settings/registry";
import { SettingsUpdateError, updateSettings } from "@/modules/settings/service";

/**
 * ISS-182: server action for the admin configuration screen and the setup
 * wizard. The actor is resolved from the session before any input is read, and
 * the capability check lives in `updateSettings` so every entry point shares
 * one authorization decision.
 */

export interface SettingsActionState {
  status: "idle" | "success" | "error";
  code?: "saved" | "invalid" | "forbidden" | "unknown_setting" | "unavailable";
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
  const changes: Record<string, string> = {};
  for (const [key, value] of form.entries()) {
    if (typeof value !== "string") continue;
    if (key.startsWith("$ACTION")) continue;
    if (value.trim().length === 0) continue;
    changes[key] = value;
  }

  try {
    const applied = await updateSettings({ actor, changes });
    revalidateTag(SETTINGS_CACHE_TAG, { expire: 0 });
    revalidatePath("/[locale]/admin/settings", "page");
    revalidatePath("/[locale]/admin/settings/configuration", "page");
    revalidatePath("/[locale]/admin/llm-costs", "page");
    revalidatePath("/[locale]/admin/setup", "page");
    return { status: "success", code: "saved", changed: applied.map((entry) => entry.key) };
  } catch (error) {
    if (error instanceof SettingsUpdateError) {
      return { status: "error", code: error.code, fields: error.fields };
    }
    // Never surface a database message: it can contain connection details.
    return { status: "error", code: "unavailable" };
  }
}
