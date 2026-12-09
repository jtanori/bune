import type { PrivacyRequestType } from "./requests";

/**
 * Approved ARCO response wording (ISS-163 / ADR-043).
 *
 * Templates are operational text, not a second copy of the request. They use a
 * neutral `{{reference}}` placeholder and never include customer data. The
 * operator copies the chosen wording into the request's response summary and
 * substitutes the reference before sending it.
 */

export type ResponseTemplateOutcome = "resolved" | "rejected" | "awaiting_subject";

export interface ResponseTemplate {
  id: string;
  type: PrivacyRequestType;
  outcome: ResponseTemplateOutcome;
  title: string;
  body: string;
}

function template(
  type: PrivacyRequestType,
  outcome: ResponseTemplateOutcome,
  title: string,
  body: string,
): ResponseTemplate {
  return { id: `${type}-${outcome}`, type, outcome, title, body };
}

export const RESPONSE_TEMPLATES: readonly ResponseTemplate[] = [
  template(
    "access",
    "resolved",
    "Access — completed",
    "We completed access request {{reference}}. A copy of the account-linked data was provided through the secure export link. If you need the information in another format, reply to this message.",
  ),
  template(
    "access",
    "rejected",
    "Access — identity not verified",
    "We could not complete access request {{reference}} because the requester's identity could not be verified. You may submit a new request with valid proof of identity.",
  ),
  template(
    "access",
    "awaiting_subject",
    "Access — verification needed",
    "To continue access request {{reference}}, we need additional identity verification. Please reply with the requested proof; do not send identity documents unless the operator has confirmed a secure channel.",
  ),
  template(
    "rectification",
    "resolved",
    "Rectification — completed",
    "We corrected the contact data identified in request {{reference}} on the open record. Financial records, line items, and payment amounts were not changed. If another record also needs correction, reply with its reference.",
  ),
  template(
    "rectification",
    "rejected",
    "Rectification — cannot be applied",
    "We could not apply the correction requested in {{reference}} because the record is closed, the data is part of an immutable financial snapshot, or the identity could not be verified. Contact support if you believe this is incorrect.",
  ),
  template(
    "rectification",
    "awaiting_subject",
    "Rectification — details needed",
    "To continue rectification request {{reference}}, please confirm the exact record (order or booking reference) and the corrected contact value. We will not change financial snapshots or line items.",
  ),
  template(
    "cancellation",
    "resolved",
    "Cancellation — processed",
    "We processed cancellation request {{reference}} through the account-deletion lifecycle. The account enters a grace period; you can cancel the deletion request from the account security tab before execution. Financial records required by law are retained.",
  ),
  template(
    "cancellation",
    "rejected",
    "Cancellation — blocked",
    "We could not process cancellation request {{reference}} because an open order or booking still requires fulfilment, or the identity could not be verified. Resolve the open commerce or contact support to continue.",
  ),
  template(
    "cancellation",
    "awaiting_subject",
    "Cancellation — confirm in account",
    "To continue cancellation request {{reference}}, use the account security tab to submit the deletion request with password re-authentication and the typed confirmation. Contact support if you cannot sign in.",
  ),
  template(
    "opposition",
    "resolved",
    "Opposition — recorded",
    "We recorded your opposition in request {{reference}} and will stop the identified processing. Processing required by a legal obligation may continue as described in the privacy notice.",
  ),
  template(
    "opposition",
    "rejected",
    "Opposition — cannot be applied",
    "We could not accept opposition request {{reference}} because the processing is required by a legal obligation or the identity could not be verified. The privacy notice describes how to escalate.",
  ),
  template(
    "opposition",
    "awaiting_subject",
    "Opposition — clarify processing",
    "To continue opposition request {{reference}}, please identify which processing or purpose you oppose. We will confirm whether an exception applies.",
  ),
];

export function responseTemplatesFor(type: PrivacyRequestType): ResponseTemplate[] {
  return RESPONSE_TEMPLATES.filter((entry) => entry.type === type);
}
