import { AdminFormSection } from "@/components/surfaces/admin/admin-form-section";
import { AdminStatusBadge } from "@/components/surfaces/admin/admin-status-badge";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { NativeHiddenInput } from "@/components/ui/hidden-input";
import { Input } from "@/components/ui/input";

/**
 * Email ownership and verified change panel (ISS-163 / ADR-043).
 *
 * Sending a verification link and starting an email change never mutate the
 * account address. The address changes only after the token sent to the new
 * address is confirmed; that is what makes newsletter/export matching safe.
 */
export interface AccountEmailPanelProps {
  locale: string;
  title: string;
  description: string;
  currentEmail: string;
  statusLabel: string;
  verified: boolean;
  verifiedLabel: string;
  unverifiedLabel: string;
  sendButton: string;
  sendAction: (formData: FormData) => void | Promise<void>;
  changeTitle: string;
  changeDescription: string;
  newEmailLabel: string;
  passwordLabel: string;
  totpLabel: string;
  changeButton: string;
  changeAction: (formData: FormData) => void | Promise<void>;
  error?: string | null;
  notice?: string | null;
}

export function AccountEmailPanel({
  locale,
  title,
  description,
  currentEmail,
  statusLabel,
  verified,
  verifiedLabel,
  unverifiedLabel,
  sendButton,
  sendAction,
  changeTitle,
  changeDescription,
  newEmailLabel,
  passwordLabel,
  totpLabel,
  changeButton,
  changeAction,
  error,
  notice,
}: AccountEmailPanelProps) {
  return (
    <AdminFormSection
      title={title}
      description={description}
      className="sm:col-span-2"
      data-testid="account-email"
    >
      {notice && (
        <Alert tone="success" data-testid="account-email-notice">
          {notice}
        </Alert>
      )}
      {error && (
        <Alert tone="danger" live="assertive" data-testid="account-email-error">
          {error}
        </Alert>
      )}

      <p className="flex flex-wrap items-center gap-2 text-sm text-fg-default">
        <span className="font-medium">{currentEmail}</span>
        <span className="text-fg-muted">{statusLabel}</span>
        <AdminStatusBadge
          status={verified ? "verified" : "unverified"}
          tone={verified ? "success" : "warning"}
          label={verified ? verifiedLabel : unverifiedLabel}
          data-testid="account-email-status"
        />
      </p>

      {!verified && (
        <form action={sendAction}>
          <NativeHiddenInput name="locale" value={locale} />
          <Button type="submit" variant="outline" size="sm">
            {sendButton}
          </Button>
        </form>
      )}

      <div className="flex flex-col gap-3 border-t border-border-subtle pt-3">
        <div>
          <p className="text-sm font-semibold text-fg-default">{changeTitle}</p>
          <p className="text-xs text-fg-muted">{changeDescription}</p>
        </div>
        <form action={changeAction} className="flex flex-col gap-3">
          <NativeHiddenInput name="locale" value={locale} />
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label={newEmailLabel} required>
              <Input type="email" name="newEmail" required maxLength={255} autoComplete="email" />
            </Field>
            <Field label={passwordLabel} required>
              <Input type="password" name="password" required autoComplete="current-password" />
            </Field>
            <Field label={totpLabel}>
              <Input name="totpCode" inputMode="numeric" autoComplete="one-time-code" />
            </Field>
          </div>
          <div>
            <Button type="submit" variant="secondary" size="sm">
              {changeButton}
            </Button>
          </div>
        </form>
      </div>
    </AdminFormSection>
  );
}
