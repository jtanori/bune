import type { AccountDeletionRow, AccountDeletionStatus } from "@/modules/privacy/deletion";

type Translate = (key: string) => string;

/** Error copy for the account deletion form; unknown codes fall back to generic. */
export function deletionErrorMessage(code: string | undefined, t: Translate): string | null {
  if (!code) return null;
  switch (code) {
    case "reauth_failed":
      return t("deletionErrorReauth");
    case "confirmation_required":
      return t("deletionErrorConfirmation");
    case "staff_account":
      return t("deletionErrorStaff");
    case "already_scheduled":
      return t("deletionErrorAlready");
    case "blocked":
      return t("deletionErrorBlocked");
    case "not_cancellable":
      return t("deletionErrorNotCancellable");
    case "not_found":
      return t("deletionErrorNotFound");
    default:
      return t("deletionErrorGeneric");
  }
}

/** Locale-formatted UTC date; deletion dates are stored as instants. */
export function formatDeletionDate(value: Date, locale: string): string {
  return new Intl.DateTimeFormat(locale, { dateStyle: "long", timeZone: "UTC" }).format(value);
}

export function isBlockedDeletion(status: AccountDeletionStatus | string): boolean {
  return status === "blocked";
}

/** Success banner copy for the account deletion flow. */
export function resolveDeletionNotice(
  query: { deletionRequested?: string; deletionCancelled?: string },
  t: Translate,
): string | null {
  if (query.deletionRequested === "1") return t("deletionSuccess");
  if (query.deletionCancelled === "1") return t("deletionCancelled");
  return null;
}

/** The active request rendered as display state, keeping date logic out of the route. */
export function deletionPanelState(
  active: AccountDeletionRow | null,
  locale: string,
): { scheduledFor: string | null; blocked: boolean; executing: boolean } {
  return {
    scheduledFor: active ? formatDeletionDate(active.scheduledFor, locale) : null,
    blocked: active ? isBlockedDeletion(active.status) : false,
    executing: active?.status === "executing",
  };
}
