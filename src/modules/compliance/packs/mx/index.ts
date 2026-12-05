import type {
  LegalContent,
  LegalIdentityField,
  LegalLocale,
  LegalPack,
  LegalSection,
} from "../../types";

export const MX_REQUIRED_FIELDS: readonly LegalIdentityField[] = [
  "legalName",
  "taxId",
  "addressLine1",
  "city",
  "state",
  "postalCode",
  "country",
  "phone",
  "contactEmail",
  "privacyEmail",
  "arcoEmail",
  "consumerAuthority",
  "consumerAuthorityUrl",
];

function draft(
  locale: LegalLocale,
  title: string,
  summary: string,
  sections: LegalSection[],
): LegalContent {
  return {
    title,
    summary,
    requiredIdentityFields: [...MX_REQUIRED_FIELDS],
    sections: [
      {
        id: "legal-review",
        title: "DRAFT — REQUIRES LEGAL REVIEW / BORRADOR — REQUIERE REVISIÓN LEGAL",
        body:
          locale === "es-MX"
            ? "Plantilla para revisión del comercio y su asesoría legal; no certifica cumplimiento. Sustituye los TODO y confirma la ley vigente y las prácticas reales antes de publicar. La aceptación de compra no autoriza publicidad ni sustituye consentimientos específicos."
            : "Template for merchant and legal review, not a compliance certification. Replace every TODO and confirm current law and actual practices before publishing. Purchase acceptance does not authorize marketing or replace purpose-specific consent.",
      },
      ...sections,
    ],
  };
}

/** Spanish-primary Mexico starter copy. Booking provisions live in refunds,
 * not a new public route; shipping/accessibility continue to use base. */
export const mxPack: LegalPack = {
  id: "mx",
  version: 1,
  updatedAt: "2026-12-03T00:00:00.000Z",
  requiredIdentityFields: MX_REQUIRED_FIELDS,
  documents: {
    "es-MX": {
      privacy: draft(
        "es-MX",
        "Aviso de Privacidad Integral",
        "Tratamiento de datos personales en México.",
        [
          {
            id: "responsable",
            title: "Responsable y domicilio",
            body: "{{legalName}}, nombre comercial {{tradeName}}, RFC {{taxId}}, con domicilio en {{address}}, es responsable del tratamiento. Contacto: {{privacyEmail}}; teléfono {{phone}}.",
          },
          {
            id: "datos",
            title: "Categorías de datos y datos sensibles",
            body: "TODO: Enumera los datos de identificación, contacto, cuenta, compra, referencias de pago y reserva realmente recabados; identifica por separado datos financieros/patrimoniales y sensibles. Si no se recaban datos sensibles, decláralo solo después de verificarlo. No solicites datos que no sean necesarios.",
          },
          {
            id: "finalidades",
            title: "Finalidades y consentimiento",
            body: "TODO: Distingue finalidades necesarias para atender pedidos y sesiones de finalidades secundarias. Identifica cada finalidad que requiere consentimiento expreso y, para datos sensibles, las formalidades aplicables; explica cómo revocarlo sin efectos retroactivos. No uses la aceptación de compra como consentimiento de publicidad. Nuevas finalidades pueden requerir un nuevo consentimiento.",
          },
          {
            id: "limitar",
            title: "Limitar uso, divulgación y revocar consentimiento",
            body: "Solicita la limitación o revocación en {{privacyEmail}}. TODO: Detalla el procedimiento gratuito, medios alternativos, exclusión de publicidad y sus efectos sobre los servicios; no condiciones la compra al consentimiento de finalidades secundarias.",
          },
          {
            id: "arco",
            title: "Derechos ARCO",
            body: "Solicitudes de acceso, rectificación, cancelación u oposición: {{arcoEmail}} o {{address}}. TODO: Explica acreditación de identidad/representación, contenido de la solicitud, medios de respuesta y limitaciones legales. Revisa los plazos aplicables de respuesta de 20 días y ejecución de 15 días, posibles prórrogas y gratuidad. La autoridad de protección de datos es la Secretaría Anticorrupción y Buen Gobierno.",
          },
          {
            id: "transferencias",
            title: "Transferencias, seguridad y conservación",
            body: "TODO: Identifica destinatarios, encargados, transferencias y consentimientos/excepciones aplicables; describe medidas reales de seguridad, periodos de conservación, bloqueo y supresión. No prometas seguridad absoluta ni ausencia de transferencias sin verificar proveedores.",
          },
          {
            id: "cambios",
            title: "Cambios al aviso",
            body: "El aviso integral se consulta en el enlace de privacidad de este sitio, {{website}}. TODO: Especifica cómo se notifican cambios, fecha de vigencia y cómo se recaba nuevo consentimiento cuando proceda.",
          },
        ],
      ),
      "privacy-simplified": draft(
        "es-MX",
        "Aviso de Privacidad Simplificado",
        "Información al recabar datos por medios electrónicos.",
        [
          {
            id: "responsable",
            title: "Identidad y domicilio",
            body: "Responsable: {{legalName}}, con domicilio en {{address}}. Contacto: {{privacyEmail}}.",
          },
          {
            id: "finalidades",
            title: "Finalidades y opciones",
            body: "TODO: Enumera las finalidades de este punto de recolección y separa las secundarias que pueden rechazarse. Para limitar el uso o divulgación y revocar consentimiento, escribe a {{privacyEmail}}; para ARCO, a {{arcoEmail}}. Detalla aquí el mecanismo accesible de negativa.",
          },
          {
            id: "integral",
            title: "Aviso integral",
            body: "Consulta el Aviso de Privacidad Integral en el enlace Privacidad del pie de este sitio ({{website}}). TODO: Confirma que sea accesible antes de enviar datos y que describa los mismos tratamientos.",
          },
        ],
      ),
      terms: draft(
        "es-MX",
        "Términos y Condiciones — México",
        "Información previa a la transacción y derechos del consumidor.",
        [
          {
            id: "proveedor",
            title: "Identidad y contacto antes de comprar",
            body: "Proveedor: {{legalName}}; nombre comercial {{tradeName}}; RFC {{taxId}}; domicilio físico en México {{address}}; teléfono {{phone}}; correo {{contactEmail}}; sitio {{website}}. Consultas y reclamaciones por estos medios antes y después de comprar. TODO: Indica horarios, zona horaria y tiempos de respuesta.",
          },
          {
            id: "seguridad",
            title: "Confidencialidad y seguridad — LFPC 76 Bis",
            body: "TODO: Describe las características reales de seguridad y confidencialidad, medios de pago y manejo de referencias de pago. No hagas afirmaciones engañosas, promociones falsas ni garantías de seguridad absoluta; presenta información clara, verificable y accesible.",
          },
          {
            id: "costos",
            title: "Costo total y comprobante",
            body: "Antes de confirmar deben informarse moneda, precio total, impuestos, envío y cualquier cargo adicional o recargo por pago. TODO: Confirma las cantidades y restricciones mostradas por el checkout, cuándo se confirma el pedido, cómo se entrega y conserva el comprobante y cómo se corrigen errores. La confirmación de pago depende del proveedor, no del simple envío del formulario.",
          },
          {
            id: "publicidad",
            title: "Negativa a comunicaciones comerciales",
            body: "Puedes rechazar comunicaciones comerciales sin perder el derecho a comprar. Solicita la negativa en {{contactEmail}}. TODO: Describe el mecanismo efectivo de baja y las preferencias; no confundas avisos necesarios del pedido con publicidad.",
          },
          {
            id: "recurrentes",
            title: "Cargos recurrentes, solo si aplican",
            body: "Este starter no implementa suscripciones ni cargos recurrentes. TODO: Confirma que no se ofrezcan. Si el comercio incorpora recurrencia, debe revisar y documentar consentimiento expreso, periodicidad e importe, aviso previo de renovación (incluido el plazo de al menos cinco días cuando resulte aplicable) y cancelación inmediata y sencilla antes de ofrecerla. Esta plantilla no habilita cobros recurrentes.",
          },
          {
            id: "derechos",
            title: "Devoluciones, reservas y reclamaciones",
            body: "Consulta la política de Devoluciones para retracto, reembolsos, cancelación y reprogramación de sesiones. Autoridad de consumo: {{consumerAuthority}}, {{consumerAuthorityUrl}}. No se excluyen derechos irrenunciables del consumidor. TODO: Define procedimiento, horarios de reclamación y jurisdicción aplicable sin limitar las atribuciones de PROFECO.",
          },
        ],
      ),
      refunds: draft(
        "es-MX",
        "Retracto, Devoluciones y Cancelación de Reservas",
        "Remedios del consumidor y condiciones de sesiones.",
        [
          {
            id: "retracto",
            title: "Retracto de cinco días hábiles",
            body: "TODO: Revisa y describe el derecho de retracto de cinco días hábiles cuando sea aplicable, el inicio del cómputo desde la entrega o firma según corresponda, cómo comunicarlo, devolver el bien y obtener restitución. Explica únicamente excepciones permitidas por ley; no impongas renuncias generales.",
          },
          {
            id: "devoluciones",
            title: "Devoluciones y reembolsos",
            body: "Solicita atención en {{contactEmail}} o {{phone}}, domicilio {{address}}. TODO: Especifica condiciones de devolución, destino, costos de transporte, productos defectuosos, bienes digitales, método y plazo de reembolso. No prometas reembolso automático: el sistema registra estados de pedido/reserva y la devolución monetaria se gestiona con el proveedor de pago.",
          },
          {
            id: "sesiones",
            title: "Cancelación y reprogramación de sesiones",
            body: "El sistema permite al cliente cancelar reservas pendientes o confirmadas con al menos 24 horas de anticipación; el cliente puede solicitar reprogramar una sesión confirmada conservando su estado. El flujo actual no aplica automáticamente el corte configurable ni vuelve a comprobar disponibilidad al reprogramar: el comercio debe verificarlo operativamente antes de confirmar un cambio. Reservas completadas, canceladas o con inasistencia no permiten cambios de autoservicio; la inasistencia se registra con la tolerancia operativa de 10 minutos. TODO: Publica el corte real de cada servicio, reglas de inasistencia, cancelaciones del comercio y reembolsos, con atención manual de derechos obligatorios. No anuncies ventanas distintas de las configuradas.",
          },
          {
            id: "quejas",
            title: "Reclamaciones, PROFECO y prueba",
            body: "Conserva número de pedido, comprobante de pago y comunicaciones. Contacto {{contactEmail}}, {{phone}}. TODO: Define mecanismo de reclamaciones, horarios y zona horaria, folio, seguimiento y plazo de respuesta. Puedes acudir a {{consumerAuthority}} (PROFECO), {{consumerAuthorityUrl}}, conforme a sus atribuciones; esta vía no excluye derechos legales.",
          },
        ],
      ),
      cookies: draft(
        "es-MX",
        "Cookies y Preferencias — México",
        "Consentimiento para almacenamiento no esencial.",
        [
          {
            id: "necesarias",
            title: "Cookies necesarias",
            body: "{{legalName}} utiliza funciones de sesión y carrito necesarias para el servicio. TODO: Lista cookies/almacenamiento, responsables, finalidad y duración reales.",
          },
          {
            id: "opcionales",
            title: "Consentimiento no esencial",
            body: "Analítica y publicidad no esenciales requieren elección previa, separada y revocable; rechazar no impide comprar. Usa Administrar cookies en el pie o el botón de preferencias de esta página. TODO: Inventaría herramientas realmente instaladas y verifica que no se activen antes del consentimiento. Contacto {{privacyEmail}}; consulta el aviso integral.",
          },
        ],
      ),
    },
    en: {
      privacy: draft(
        "en",
        "Comprehensive Privacy Notice — Mexico",
        "Personal information processing in Mexico.",
        [
          {
            id: "controller",
            title: "Controller and address",
            body: "{{legalName}}, trading as {{tradeName}}, RFC {{taxId}}, at {{address}}, is the controller. Privacy contact: {{privacyEmail}}, telephone {{phone}}.",
          },
          {
            id: "categories",
            title: "Data categories and sensitive information",
            body: "TODO: List identification, contact, account, order, payment-reference and booking data actually collected. Identify financial/property and sensitive categories separately; only state that sensitive data is not collected after verifying actual practices.",
          },
          {
            id: "purposes",
            title: "Purposes and consent",
            body: "TODO: Separate necessary purposes from optional ones, identify express consent and sensitive-data formalities, and explain revocation without retroactive effects. Checkout acceptance is not marketing consent. New purposes may require new consent.",
          },
          {
            id: "limit",
            title: "Limit use and disclosure",
            body: "Send limitation or revocation requests to {{privacyEmail}}. TODO: Describe free accessible methods, marketing refusal, alternative channels and consequences for services without conditioning purchases on optional uses.",
          },
          {
            id: "arco",
            title: "ARCO rights",
            body: "Access, rectification, cancellation and opposition requests: {{arcoEmail}} or {{address}}. TODO: Specify identity/representation checks, request contents, response methods and legal limits. Review applicable 20-day response and 15-day execution periods, extensions and free access. The data-protection authority is the Secretaría Anticorrupción y Buen Gobierno.",
          },
          {
            id: "transfers",
            title: "Recipients, security and retention",
            body: "TODO: Identify processors, recipients, transfers and required consent/exceptions; describe actual safeguards, retention, blocking and deletion. Do not promise absolute security.",
          },
          {
            id: "changes",
            title: "Notice changes",
            body: "Find the comprehensive notice through the privacy link on {{website}}. TODO: State change-notification procedure, effective date and renewed consent when required.",
          },
        ],
      ),
      "privacy-simplified": draft(
        "en",
        "Simplified Privacy Notice — Mexico",
        "Notice at electronic collection points.",
        [
          {
            id: "controller",
            title: "Controller and address",
            body: "{{legalName}}, {{address}}. Privacy contact: {{privacyEmail}}.",
          },
          {
            id: "purposes",
            title: "Purposes and choices",
            body: "TODO: List the purposes at this collection point, distinguish optional uses, and provide an accessible refusal mechanism. Limit use/disclosure or revoke consent via {{privacyEmail}}; ARCO requests via {{arcoEmail}}.",
          },
          {
            id: "full",
            title: "Comprehensive notice",
            body: "The comprehensive notice is available through the storefront Privacy link at {{website}}. TODO: Verify access before collection and consistency between both notices.",
          },
        ],
      ),
      terms: draft(
        "en",
        "Consumer Terms — Mexico",
        "Pre-transaction disclosures and consumer rights.",
        [
          {
            id: "supplier",
            title: "Supplier and complaint channels",
            body: "{{legalName}}, trading as {{tradeName}}, RFC {{taxId}}, physical Mexican address {{address}}, telephone {{phone}}, email {{contactEmail}}, website {{website}}. TODO: Give complaint hours, time zone and response time before purchase.",
          },
          {
            id: "security",
            title: "Confidentiality and security — LFPC 76 Bis",
            body: "TODO: Describe actual security features, confidentiality and payment handling. Use clear verifiable information, avoid deceptive practices and do not claim absolute security.",
          },
          {
            id: "charges",
            title: "Total charges and transaction proof",
            body: "Disclose currency, total price, taxes, shipping and every surcharge before confirmation. TODO: Verify checkout amounts and restrictions; explain confirmation, delivery, correcting errors and obtaining/retaining transaction proof. Payment is confirmed by the provider, not merely by submitting a form.",
          },
          {
            id: "marketing",
            title: "Refusing commercial notices",
            body: "Commercial notices may be refused without losing access to purchases; contact {{contactEmail}}. TODO: Describe the effective opt-out and distinguish necessary order communications from marketing.",
          },
          {
            id: "recurring",
            title: "Recurring charges, if applicable",
            body: "This starter does not implement subscriptions or recurring charges. TODO: Confirm none are offered. If added later, review express consent, frequency/amount, advance renewal notice (including at least five days where applicable) and immediate accessible cancellation before offering them. This template does not enable billing.",
          },
          {
            id: "rights",
            title: "Returns, bookings and complaints",
            body: "See Returns for withdrawal, refunds and session changes. Consumer authority: {{consumerAuthority}}, {{consumerAuthorityUrl}}. Mandatory consumer rights are not waived. TODO: Define complaint process/hours and applicable jurisdiction without limiting PROFECO powers.",
          },
        ],
      ),
      refunds: draft(
        "en",
        "Withdrawal, Returns & Booking Cancellations — Mexico",
        "Consumer remedies and session conditions.",
        [
          {
            id: "withdrawal",
            title: "Five-business-day withdrawal",
            body: "TODO: Review and describe the five-business-day withdrawal right where applicable, when the period starts from delivery/signing as appropriate, notification, return and restitution. Describe only legally permitted exceptions; do not impose blanket waivers.",
          },
          {
            id: "refunds",
            title: "Returns and refunds",
            body: "Contact {{contactEmail}} or {{phone}}, at {{address}}. TODO: State return conditions/address, delivery costs, defective goods and digital-product rules, refund method and timing. Refunds are handled with the payment provider, not automatically triggered by a booking status.",
          },
          {
            id: "bookings",
            title: "Cancellation and rescheduling",
            body: "Customers can cancel pending or confirmed sessions at least 24 hours before the start; customers may request a confirmed session's time change while retaining its state. The current reschedule path does not automatically enforce the configurable cutoff or recheck availability: the merchant must verify these operationally before confirming a change. Completed, cancelled and no-show states cannot be changed through customer self-service; operational no-show marking uses a 10-minute grace period. TODO: Publish each actual cutoff, no-show terms, merchant cancellations and refund rules; provide manual remedies for mandatory rights and do not advertise windows different from configuration.",
          },
          {
            id: "complaints",
            title: "Complaints, PROFECO and proof",
            body: "Keep the order number, payment proof and communications. Contact {{contactEmail}}, {{phone}}. TODO: Specify complaint hours/time zone, tracking/reference and response periods. Consumers may contact {{consumerAuthority}} (PROFECO), {{consumerAuthorityUrl}}, without waiving legal rights.",
          },
        ],
      ),
      cookies: draft("en", "Cookies & Preferences — Mexico", "Choice for non-essential storage.", [
        {
          id: "necessary",
          title: "Necessary functions",
          body: "{{legalName}} uses essential session/cart functions. TODO: List actual cookies/storage, providers, purposes and lifetimes.",
        },
        {
          id: "optional",
          title: "Non-essential consent",
          body: "Non-essential analytics and marketing require prior, separate, revocable choice; refusal does not prevent purchases. Use Manage Cookies in the footer or this page's preferences button. TODO: Inventory installed tools and verify they do not activate before consent. Contact {{privacyEmail}} and see the comprehensive notice.",
        },
      ]),
    },
  },
};
