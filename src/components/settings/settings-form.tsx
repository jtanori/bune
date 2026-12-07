"use client";

import { useActionState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { saveSettingsAction, type SettingsActionState } from "@/app/actions/settings";
import { AdminFormSection } from "@/components/surfaces/admin/admin-form-section";
import { AdminStatusBadge } from "@/components/surfaces/admin/admin-status-badge";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";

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
  const [state, submit, pending] = useActionState<SettingsActionState, FormData>(
    saveSettingsAction,
    {
      status: "idle",
    },
  );
  const router = useRouter();

  useEffect(() => {
    if (state.status === "success") router.refresh();
  }, [state, router]);

  return (
    <form action={submit} className="flex flex-col gap-4" data-testid="settings-form">
      {settings.map((field) => {
        const invalid = state.status === "error" && state.fields?.includes(field.key);
        const id = `setting-${field.key}`;
        return (
          <AdminFormSection
            key={field.key}
            // The section heading names the row; the control below is labelled
            // by a real `<label>` (the `Field` wrapper) because a heading is not
            // an accessible name. `title` stays for the visual heading and
            // `field.label` is repeated on the control on purpose.
            title={field.label}
            description={field.help}
            data-testid={`setting-row-${field.key}`}
            data-source={field.source}
            actions={
              <span data-testid={`setting-source-${field.key}`}>
                <AdminStatusBadge
                  status={field.source}
                  tone={field.source === "stored" ? "success" : "neutral"}
                  label={field.sourceLabel}
                />
              </span>
            }
          >
            {/* Render-callback form: the control is not a direct child of
                `Field` (it is selected by a ternary and, for scalars, sits in a
                flex row with its unit), so cloning association props onto
                "the child" would land them on a wrapper `div` and leave the
                input with no `aria-describedby`/`aria-invalid`. Taking the
                props explicitly puts them on the control in every branch. */}
            {/*
              NOT `required`: these controls are validated by the server action,
              which is what renders the rejection copy. A native `required`
              attribute makes the browser refuse to submit an out-of-range value
              at all, so the server never sees it and the test asserting the
              rejection has nothing to find. A settings value has a fallback,
              so it is never "missing" — only wrong.
            */}
            <Field label={field.label} htmlFor={id}>
              {(control) =>
                typeof field.value === "boolean" ? (
                  // A select, not a checkbox: an unchecked checkbox submits
                  // nothing and a paired hidden input would clobber a checked
                  // one, which is exactly the ambiguity that lets a paid module
                  // be switched on or off by accident.
                  <Select
                    {...control}
                    name={field.key}
                    defaultValue={field.value ? "true" : "false"}
                    data-testid={`setting-toggle-${field.key}`}
                    className="max-w-xs"
                  >
                    <option value="true">On</option>
                    <option value="false">Off</option>
                  </Select>
                ) : field.options ? (
                  <Select {...control} name={field.key} defaultValue={String(field.value)}>
                    {field.options.map((option) => (
                      <option key={option} value={option}>
                        {option}
                      </option>
                    ))}
                  </Select>
                ) : (
                  <div className="flex items-center gap-2">
                    <Input
                      {...control}
                      name={field.key}
                      defaultValue={String(field.value)}
                      inputMode={typeof field.value === "number" ? "decimal" : "text"}
                      className="max-w-xs"
                    />
                    {field.unit && <span className="text-xs text-fg-muted">{field.unit}</span>}
                  </div>
                )
              }
            </Field>

            {field.safeDefaultOff && (
              <Alert tone="warning" live="off">
                {labels.explain}
              </Alert>
            )}
            {field.invalid && (
              <p
                role="alert"
                className="text-xs font-medium text-status-error"
                data-testid={`setting-invalid-${field.key}`}
              >
                {labels.invalid}
              </p>
            )}
            {invalid && (
              <p
                role="alert"
                className="text-xs font-medium text-status-error"
                data-testid={`setting-rejected-${field.key}`}
              >
                {labels.invalid}
              </p>
            )}
          </AdminFormSection>
        );
      })}

      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="submit"
          variant="primary"
          size="sm"
          loading={pending}
          data-testid="settings-save"
        >
          {pending ? labels.pending : labels.save}
        </Button>
        {state.status === "success" && (
          <span className="text-sm font-medium text-status-success" data-testid="settings-saved">
            {labels.saved}
          </span>
        )}
        {state.status === "error" && state.code !== "invalid" && (
          <p
            role="alert"
            className="text-sm font-medium text-status-error"
            data-testid="settings-error"
          >
            {labels.invalid}
          </p>
        )}
      </div>
    </form>
  );
}
