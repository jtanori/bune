"use client";

import { useActionState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { saveSettingsAction, type SettingsActionState } from "@/app/actions/settings";

export interface SettingsFormField {
  key: string;
  label: string;
  help: string;
  value: unknown;
  source: "stored" | "env" | "fallback";
  sourceLabel: string;
  invalid: boolean;
  options?: readonly string[];
  unit?: string;
  safeDefaultOff: boolean;
}

export interface SettingsFormLabels {
  save: string;
  saved: string;
  pending: string;
  invalid: string;
  inherited: string;
  explain: string;
}

/**
 * ISS-182: the configuration editor.
 *
 * Every row shows where its current value comes from, and a boolean toggle
 * renders its *actual* state rather than a "checked by default" checkbox, so an
 * operator can never enable a paid module by submitting a form they did not
 * intend to change.
 */
export function SettingsForm({
  settings,
  labels,
}: {
  settings: SettingsFormField[];
  labels: SettingsFormLabels;
}) {
  const [state, submit, pending] = useActionState<SettingsActionState, FormData>(saveSettingsAction, {
    status: "idle",
  });
  const router = useRouter();

  useEffect(() => {
    if (state.status === "success") router.refresh();
  }, [state, router]);

  return (
    <form action={submit} className="mt-6 space-y-4" data-testid="settings-form">
      {settings.map((field) => {
        const invalid = state.status === "error" && state.fields?.includes(field.key);
        const id = `setting-${field.key}`;
        return (
          <div
            key={field.key}
            className="rounded-xl border border-zinc-200 bg-white p-5"
            data-testid={`setting-row-${field.key}`}
            data-source={field.source}
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <label htmlFor={id} className="font-semibold text-zinc-900">
                {field.label}
              </label>
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                  field.source === "stored"
                    ? "bg-emerald-100 text-emerald-800"
                    : "bg-zinc-100 text-zinc-600"
                }`}
                data-testid={`setting-source-${field.key}`}
              >
                {field.sourceLabel}
              </span>
            </div>
            <p className="mt-1 text-sm text-zinc-600">{field.help}</p>

            <div className="mt-3">
              {typeof field.value === "boolean" ? (
                // A select, not a checkbox: an unchecked checkbox submits
                // nothing and a paired hidden input would clobber a checked one,
                // which is exactly the ambiguity that lets a paid module be
                // switched on or off by accident.
                <select
                  id={id}
                  name={field.key}
                  defaultValue={field.value ? "true" : "false"}
                  data-testid={`setting-toggle-${field.key}`}
                  className="block w-full max-w-xs rounded-lg border border-zinc-300 bg-white p-2.5 text-sm"
                >
                  <option value="true">On</option>
                  <option value="false">Off</option>
                </select>
              ) : field.options ? (
                <select
                  id={id}
                  name={field.key}
                  defaultValue={String(field.value)}
                  className="block w-full rounded-lg border border-zinc-300 bg-white p-2.5 text-sm"
                >
                  {field.options.map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </select>
              ) : (
                <div className="flex items-center gap-2">
                  <input
                    id={id}
                    name={field.key}
                    defaultValue={String(field.value)}
                    inputMode={typeof field.value === "number" ? "decimal" : "text"}
                    className="block w-full max-w-md rounded-lg border border-zinc-300 bg-white p-2.5 text-sm"
                  />
                  {field.unit && <span className="text-xs text-zinc-500">{field.unit}</span>}
                </div>
              )}
            </div>

            {field.safeDefaultOff && (
              <p className="mt-2 text-xs font-medium text-amber-800">{labels.explain}</p>
            )}
            {field.invalid && (
              <p className="mt-2 text-xs font-medium text-red-700" data-testid={`setting-invalid-${field.key}`}>
                {labels.invalid}
              </p>
            )}
            {invalid && (
              <p className="mt-2 text-xs font-medium text-red-700" data-testid={`setting-rejected-${field.key}`}>
                {labels.invalid}
              </p>
            )}
          </div>
        );
      })}

      <div className="flex items-center gap-3">
        <button
          type="submit"
          disabled={pending}
          data-testid="settings-save"
          className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
        >
          {pending ? labels.pending : labels.save}
        </button>
        {state.status === "success" && (
          <span className="text-sm font-medium text-emerald-700" data-testid="settings-saved">
            {labels.saved}
          </span>
        )}
        {state.status === "error" && state.code !== "invalid" && (
          <span className="text-sm font-medium text-red-700" data-testid="settings-error">
            {labels.invalid}
          </span>
        )}
      </div>
    </form>
  );
}
