import { AdminFormSection } from "@/components/surfaces/admin/admin-form-section";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { NativeHiddenInput } from "@/components/ui/hidden-input";
import { Input } from "@/components/ui/input";

/**
 * Account deletion request/cancel panel (ISS-163 / ADR-043).
 *
 * Presentation only: the route supplies the active request state, formatted
 * date, error/notice copy, and server actions. The destructive action is a
 * request — the grace period and cancel path stay visible while it is active.
 */
export interface AccountDeletionPanelProps {
  locale: string;
  title: string;
  description: string;
  passwordLabel: string;
  totpLabel: string;
  confirmationLabel: string;
  confirmationHint: string;
  submitLabel: string;
  cancelLabel: string;
  requestAction: (formData: FormData) => void | Promise<void>;
  cancelAction: (formData: FormData) => void | Promise<void>;
  /** Already formatted by the route for the active locale. */
  scheduledFor?: string | null;
  blocked?: boolean;
  executing?: boolean;
  scheduledLabel: string;
  blockedLabel: string;
  executingLabel: string;
  error?: string | null;
  notice?: string | null;
}

export function AccountDeletionPanel({
  locale,
  title,
  description,
  passwordLabel,
  totpLabel,
  confirmationLabel,
  confirmationHint,
  submitLabel,
  cancelLabel,
  requestAction,
  cancelAction,
  scheduledFor,
  blocked,
  executing,
  scheduledLabel,
  blockedLabel,
  executingLabel,
  error,
  notice,
}: AccountDeletionPanelProps) {
  return (
    <AdminFormSection
      title={title}
      description={description}
      className="sm:col-span-2"
      data-testid="account-deletion"
    >
      {notice && (
        <Alert tone="success" data-testid="account-deletion-notice">
          {notice}
        </Alert>
      )}
      {error && (
        <Alert tone="danger" live="assertive" data-testid="account-deletion-error">
          {error}
        </Alert>
      )}

      {executing ? (
        <Alert tone="warning" data-testid="account-deletion-executing">
          {executingLabel}
        </Alert>
      ) : scheduledFor ? (
        <div className="flex flex-col gap-3">
          <Alert tone={blocked ? "danger" : "warning"}>
            {blocked ? blockedLabel : scheduledLabel}{" "}
            <span className="font-semibold">{scheduledFor}</span>
          </Alert>
          <form action={cancelAction}>
            <NativeHiddenInput name="locale" value={locale} />
            <Button type="submit" variant="outline" size="sm">
              {cancelLabel}
            </Button>
          </form>
        </div>
      ) : (
        <form action={requestAction} className="flex flex-col gap-3">
          <NativeHiddenInput name="locale" value={locale} />
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={passwordLabel} required>
              <Input type="password" name="password" required autoComplete="current-password" />
            </Field>
            <Field label={totpLabel}>
              <Input name="totpCode" inputMode="numeric" autoComplete="one-time-code" />
            </Field>
          </div>
          <Field label={confirmationLabel} hint={confirmationHint} required>
            <Input name="confirmation" required autoComplete="off" placeholder="DELETE" />
          </Field>
          <div>
            <Button type="submit" variant="destructive" size="sm">
              {submitLabel}
            </Button>
          </div>
        </form>
      )}
    </AdminFormSection>
  );
}
