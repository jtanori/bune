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

const RESPONSE_TEMPLATES_ES_MX_TEXT: Record<string, { title: string; body: string }> = {
  "access-resolved": {
    title: "Acceso — completado",
    body: "Completamos la solicitud de acceso {{reference}}. Proporcionamos una copia de los datos vinculados a la cuenta mediante el enlace seguro de exportación. Si necesitas la información en otro formato, responde a este mensaje.",
  },
  "access-rejected": {
    title: "Acceso — identidad no verificada",
    body: "No pudimos completar la solicitud de acceso {{reference}} porque no se pudo verificar la identidad del solicitante. Puedes enviar una nueva solicitud con una prueba de identidad válida.",
  },
  "access-awaiting_subject": {
    title: "Acceso — se necesita verificación",
    body: "Para continuar con la solicitud de acceso {{reference}}, necesitamos verificación de identidad adicional. Responde con la prueba solicitada; no envíes documentos de identidad salvo que el operador haya confirmado un canal seguro.",
  },
  "rectification-resolved": {
    title: "Rectificación — completada",
    body: "Corregimos los datos de contacto identificados en la solicitud {{reference}} en el registro abierto. No se modificaron los registros financieros, las líneas ni los importes de pago. Si otro registro también necesita corrección, responde con su referencia.",
  },
  "rectification-rejected": {
    title: "Rectificación — no se puede aplicar",
    body: "No pudimos aplicar la corrección solicitada en {{reference}} porque el registro está cerrado, los datos forman parte de un registro financiero inmutable o no se pudo verificar la identidad. Contacta a soporte si crees que esto es incorrecto.",
  },
  "rectification-awaiting_subject": {
    title: "Rectificación — faltan datos",
    body: "Para continuar con la solicitud de rectificación {{reference}}, confirma el registro exacto (pedido o reserva) y el dato de contacto corregido. No modificaremos registros financieros ni líneas.",
  },
  "cancellation-resolved": {
    title: "Cancelación — procesada",
    body: "Procesamos la solicitud de cancelación {{reference}} mediante el ciclo de eliminación de cuenta. La cuenta entra en un periodo de gracia; puedes cancelar la solicitud de eliminación desde la pestaña de seguridad de la cuenta antes de la ejecución. Los registros financieros exigidos por ley se conservan.",
  },
  "cancellation-rejected": {
    title: "Cancelación — bloqueada",
    body: "No pudimos procesar la solicitud de cancelación {{reference}} porque aún hay un pedido o reserva abiertos que requieren cumplimiento, o no se pudo verificar la identidad. Resuelve la operación abierta o contacta a soporte para continuar.",
  },
  "cancellation-awaiting_subject": {
    title: "Cancelación — confirma en la cuenta",
    body: "Para continuar con la solicitud de cancelación {{reference}}, usa la pestaña de seguridad de la cuenta para enviar la solicitud de eliminación con reautenticación y la confirmación escrita. Contacta a soporte si no puedes iniciar sesión.",
  },
  "opposition-resolved": {
    title: "Oposición — registrada",
    body: "Registramos tu oposición en la solicitud {{reference}} y detendremos el tratamiento identificado. El tratamiento exigido por una obligación legal puede continuar según lo descrito en el aviso de privacidad.",
  },
  "opposition-rejected": {
    title: "Oposición — no se puede aplicar",
    body: "No pudimos aceptar la solicitud de oposición {{reference}} porque el tratamiento es exigido por una obligación legal o no se pudo verificar la identidad. El aviso de privacidad describe cómo escalar.",
  },
  "opposition-awaiting_subject": {
    title: "Oposición — aclara el tratamiento",
    body: "Para continuar con la solicitud de oposición {{reference}}, indica qué tratamiento o finalidad rechazas. Confirmaremos si aplica una excepción.",
  },
};

/** Spanish wording keyed by the same stable ids; English is the fallback. */
export const RESPONSE_TEMPLATES_ES_MX: readonly ResponseTemplate[] = RESPONSE_TEMPLATES.map(
  (entry) => ({ ...entry, ...(RESPONSE_TEMPLATES_ES_MX_TEXT[entry.id] ?? {}) }),
);

export function responseTemplatesFor(
  type: PrivacyRequestType,
  locale: string = "en",
): ResponseTemplate[] {
  const source = locale === "es-MX" ? RESPONSE_TEMPLATES_ES_MX : RESPONSE_TEMPLATES;
  return source.filter((entry) => entry.type === type);
}
