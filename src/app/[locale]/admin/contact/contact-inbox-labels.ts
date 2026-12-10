import type { ContactStatus } from "@/modules/contact/service";

/**
 * Pure label helpers for the contact inbox.
 *
 * Extracted for two reasons: the route was over the 250-line ceiling in
 * `tests/unit/surfaces/palette-gate.test.ts` AC-07 once the empty states were
 * added, and these mappings are the part of the page worth testing without a
 * database or a session. They take an already-bound translator so they stay
 * free of `next-intl` server context.
 */

type Translate = (key: string) => string;

/** Human label for a message status; unknown values fall back to "open". */
export function contactStatusLabel(status: string, t: Translate): string {
  switch (status) {
    case "read":
      return t("contactStatusRead");
    case "replied":
      return t("contactStatusReplied");
    case "spam":
      return t("contactStatusSpam");
    default:
      return t("contactStatusOpen");
  }
}

/**
 * The legal status transitions offered for a message, mirroring the service
 * state machine. The server re-validates every one of them, so a stale page can
 * never force an illegal transition — this is the affordance, not the boundary.
 */
export function contactTransitions(
  status: string,
  t: Translate,
): Array<{ value: ContactStatus; label: string }> {
  switch (status) {
    case "open":
      return [
        { value: "read", label: t("contactMarkRead") },
        { value: "replied", label: t("contactMarkReplied") },
        { value: "spam", label: t("contactMarkSpam") },
      ];
    case "read":
      return [
        { value: "replied", label: t("contactMarkReplied") },
        { value: "spam", label: t("contactMarkSpam") },
      ];
    case "replied":
      return [
        { value: "read", label: t("contactMarkRead") },
        { value: "spam", label: t("contactMarkSpam") },
      ];
    default:
      return [{ value: "open", label: t("contactRestore") }];
  }
}

/** Maps the `?error=` code to copy. An unknown code still says something failed. */
export function contactErrorMessage(error: string | undefined, t: Translate): string | null {
  if (!error) return null;
  if (error === "invalid_transition") return t("contactErrorInvalidTransition");
  if (error === "delivery_pending") return t("contactDeliveryPending");
  if (error === "not_found") return t("contactErrorNotFound");
  if (error === "invalid_input") return t("contactErrorInvalidInput");
  if (error === "delivery_failed") return t("contactErrorDeliveryFailed");
  return t("contactErrorGeneric");
}

/** Result copy after a contact recovery action. */
export function contactResultMessage(
  deleted: string | undefined,
  retried: string | undefined,
  t: Translate,
): string {
  if (deleted) return t("contactDeleted");
  if (retried === "uncertain") return t("contactRetryUncertain");
  if (retried === "failed") return t("contactRetryFailed");
  if (retried === "sent") return t("contactRetrySent");
  return t("contactAlreadyNotified");
}
