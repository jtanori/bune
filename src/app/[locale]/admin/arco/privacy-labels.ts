import type { PrivacyRequestStatus } from "@/modules/privacy/requests";

/**
 * Pure labels for the ARCO inbox (ISS-163 / ADR-043).
 *
 * Extracted so the page stays under the admin-page ceiling and the vocabulary
 * is testable without a database or a session. The caller passes an
 * already-bound translator.
 */

export type Translate = (key: string) => string;

export function privacyStatusLabel(status: string, t: Translate): string {
  switch (status) {
    case "in_review":
      return t("privacyStatusInReview");
    case "awaiting_subject":
      return t("privacyStatusAwaitingSubject");
    case "resolved":
      return t("privacyStatusResolved");
    case "rejected":
      return t("privacyStatusRejected");
    case "cancelled":
      return t("privacyStatusCancelled");
    default:
      return t("privacyStatusReceived");
  }
}

export function privacyTypeLabel(type: string, t: Translate): string {
  switch (type) {
    case "rectification":
      return t("privacyTypeRectification");
    case "cancellation":
      return t("privacyTypeCancellation");
    case "opposition":
      return t("privacyTypeOpposition");
    default:
      return t("privacyTypeAccess");
  }
}

export function privacyChannelLabel(channel: string, t: Translate): string {
  switch (channel) {
    case "email":
      return t("privacyChannelEmail");
    case "admin":
      return t("privacyChannelAdmin");
    default:
      return t("privacyChannelAccount");
  }
}

export function privacyTransitionLabel(status: PrivacyRequestStatus, t: Translate): string {
  switch (status) {
    case "in_review":
      return t("privacyStartReview");
    case "awaiting_subject":
      return t("privacyAwaitingSubject");
    case "resolved":
      return t("privacyResolve");
    case "rejected":
      return t("privacyReject");
    case "cancelled":
      return t("privacyCancel");
    default:
      return t("privacyStatusReceived");
  }
}

export function privacyErrorMessage(code: string | undefined, t: Translate): string | null {
  if (!code) return null;
  switch (code) {
    case "invalid_transition":
      return t("privacyErrorInvalidTransition");
    case "response_required":
      return t("privacyErrorResponseRequired");
    case "invalid_email":
      return t("privacyErrorInvalidEmail");
    case "not_found":
      return t("privacyErrorNotFound");
    case "invalid_type":
      return t("privacyErrorInvalidType");
    default:
      return t("privacyErrorGeneric");
  }
}

/** Errors from the staff-mediated contact correction (ISS-163). */
export function rectificationErrorMessage(code: string | undefined, t: Translate): string | null {
  if (!code) return null;
  switch (code) {
    case "invalid_status":
      return t("privacyErrorInvalidStatus");
    case "invalid_target":
      return t("privacyErrorInvalidTarget");
    case "closed_record":
      return t("privacyErrorClosedRecord");
    case "invalid_fields":
      return t("privacyErrorInvalidFields");
    case "account_email_verification_required":
      return t("privacyErrorAccountEmailVerificationRequired");
    case "already_rectified":
      return t("privacyErrorAlreadyRectified");
    case "not_found":
      return t("privacyErrorNotFound");
    case "invalid_type":
      return t("privacyErrorInvalidType");
    default:
      return t("privacyErrorGeneric");
  }
}
