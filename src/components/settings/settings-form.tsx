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
import { Select, type SelectOption } from "@/components/ui/select";
import { NativeHiddenInput } from "@/components/ui/hidden-input";

export interface SettingsFormField {
  key: string;
  label: string;
  help: string;
  value: unknown;
  source: "stored" | "env" | "fallback";
  sourceLabel: string;
  invalid: boolean;
  options?: readonly string[];
  productChoices?: SelectOption[];
  unit?: string;
  safeDefaultOff: boolean;
}

export interface SettingsFormLabels {
  save: string;
  saved: string;
  refreshFailed: string;
  conflict: string;
  unavailable: string;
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
  formId = "settings",
}: {
  formId?: string;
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
    <form action={submit} className="flex min-w-0 flex-col gap-4" data-testid={`${formId}-form`}>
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
            {field.productChoices && (
              <NativeHiddenInput name="expectedHeroProductId" value={String(field.value)} />
            )}
            <Field
              label={field.label}
              htmlFor={id}
              error={
                invalid ? (
                  <span data-testid={`setting-rejected-${field.key}`}>
                    {state.code === "conflict" ? labels.conflict : labels.invalid}
                  </span>
                ) : undefined
              }
            >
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
                ) : field.productChoices ? (
                  <Select
                    {...control}
                    key={String(field.value)}
                    name={field.key}
                    options={field.productChoices}
                    defaultValue={String(field.value)}
                    className="max-w-full"
                  />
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
          </AdminFormSection>
        );
      })}

      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="submit"
          variant="primary"
          size="sm"
          loading={pending}
          data-testid={`${formId}-save`}
        >
          {pending ? labels.pending : labels.save}
        </Button>
        {state.status === "success" && (
          <span
            className="text-sm font-medium text-status-success"
            role="status"
            data-testid={`${formId}-saved`}
          >
            {state.code === "refresh_failed" ? labels.refreshFailed : labels.saved}
          </span>
        )}
        {state.status === "error" && !state.fields?.length && (
          <p
            role="alert"
            className="text-sm font-medium text-status-error"
            data-testid={`${formId}-error`}
          >
            {state.code === "unavailable" ? labels.unavailable : labels.invalid}
          </p>
        )}
      </div>
    </form>
  );
}
