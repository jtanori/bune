import type {
  LegalContent,
  LegalIdentityField,
  LegalLocale,
  LegalPack,
  LegalSection,
} from "../../types";

const required: LegalIdentityField[] = ["legalName", "addressLine1", "contactEmail"];

function template(
  locale: LegalLocale,
  title: string,
  summary: string,
  sections: LegalSection[],
  extra: LegalIdentityField[] = [],
): LegalContent {
  return {
    title,
    summary,
    requiredIdentityFields: [...required, ...extra],
    sections: [
      {
        id: "legal-review",
        title:
          locale === "en"
            ? "DRAFT — REQUIRES LEGAL REVIEW"
            : "DRAFT — REQUIRES LEGAL REVIEW / BORRADOR — REQUIERE REVISIÓN LEGAL",
        body:
          locale === "en"
            ? "This starter document is not legal advice or a reviewed policy. The merchant must replace all TODO content, describe actual practices, and obtain appropriate legal review before publishing."
            : "Este documento inicial no es asesoría legal ni una política revisada. El comercio debe sustituir todos los textos TODO, describir sus prácticas reales y obtener la revisión legal adecuada antes de publicarlo.",
      },
      ...sections,
    ],
  };
}

/** Version/date belong to this template revision, not the date of a page request. */
export const basePack: LegalPack = {
  id: "base",
  version: 1,
  updatedAt: "2026-12-03T00:00:00.000Z",
  requiredIdentityFields: required,
  documents: {
    en: {
      privacy: template(
        "en",
        "Privacy Policy",
        "How the merchant handles personal information.",
        [
          {
            id: "controller",
            title: "Who is responsible",
            body: "{{legalName}}, at {{address}}, is the merchant responsible for the practices described here. Privacy questions and requests: {{privacyEmail}}. General support: {{contactEmail}}.",
          },
          {
            id: "information",
            title: "Information and purposes",
            body: "TODO: List the contact, account, order, payment-reference and booking information actually collected, its sources, and each purpose. Distinguish information needed to deliver a purchase from optional marketing or analytics.",
          },
          {
            id: "sharing-retention",
            title: "Service providers and retention",
            body: "TODO: Identify payment, delivery, email, hosting and other recipients, relevant transfers, security practices and retention/deletion periods. Do not claim that information is never shared if a service provider receives it.",
          },
          {
            id: "rights",
            title: "Requests and changes",
            body: "Contact {{privacyEmail}} to ask about access, correction, deletion or withdrawal of optional consent. TODO: Describe the applicable rights, identity-verification process, response periods and how policy changes are communicated.",
          },
        ],
        ["privacyEmail"],
      ),
      "privacy-simplified": template(
        "en",
        "Privacy Notice — Summary",
        "A short notice for places where information is collected.",
        [
          {
            id: "controller",
            title: "Merchant and contact",
            body: "{{legalName}} is located at {{address}}. Contact {{privacyEmail}} about personal information.",
          },
          {
            id: "purposes",
            title: "Why information is requested",
            body: "TODO: State the purposes of this collection point, which are optional, and how to decline or withdraw optional uses. The full Privacy Policy is available from the storefront privacy link.",
          },
        ],
        ["privacyEmail"],
      ),
      terms: template(
        "en",
        "Terms of Service",
        "Conditions for purchasing products and booking services.",
        [
          {
            id: "merchant",
            title: "Merchant and support",
            body: "Purchases are offered by {{legalName}}, {{address}}. Questions or complaints: {{contactEmail}} or {{phone}}.",
          },
          {
            id: "orders",
            title: "Orders, prices and payment",
            body: "TODO: Describe when an order becomes binding, supported payment methods, currencies, taxes, delivery charges and order-confirmation procedures. Total charges and any relevant restrictions must be disclosed before purchase.",
          },
          {
            id: "fulfillment",
            title: "Products, digital items and bookings",
            body: "TODO: Describe physical delivery, digital access, service scope, booking requirements and any cancellation/rescheduling conditions. Refer customers to the Shipping and Refunds policies.",
          },
          {
            id: "disputes",
            title: "Complaints and applicable rights",
            body: "Contact {{contactEmail}} for assistance. TODO: Specify complaint handling, applicable jurisdiction and mandatory consumer rights without attempting to waive rights that cannot be waived.",
          },
        ],
        ["phone"],
      ),
      cookies: template(
        "en",
        "Cookie Policy",
        "Cookies and similar storage used by this storefront.",
        [
          {
            id: "essential",
            title: "Essential functionality",
            body: "{{legalName}} uses session and cart functionality to provide the store. TODO: List the actual cookies or storage keys, purposes, providers and lifetimes.",
          },
          {
            id: "optional",
            title: "Optional storage and preferences",
            body: "Use the cookie preferences control to review your choices. TODO: List optional analytics or marketing tools, explain how consent is honored, and remove categories that are not in use. Privacy contact: {{privacyEmail}}.",
          },
        ],
        ["privacyEmail"],
      ),
      shipping: template(
        "en",
        "Shipping Policy",
        "Delivery information for physical and digital purchases.",
        [
          {
            id: "physical",
            title: "Physical delivery",
            body: "{{legalName}} can be contacted at {{address}} or {{contactEmail}}. TODO: State served regions, preparation times, carrier estimates, costs, taxes/customs and tracking procedures. Do not promise delivery periods the store cannot meet.",
          },
          {
            id: "digital",
            title: "Digital delivery and services",
            body: "TODO: Explain how customers receive digital downloads and booking confirmations, relevant access limits and what to do if delivery fails.",
          },
          {
            id: "problems",
            title: "Delivery problems",
            body: "Contact {{contactEmail}} about delayed, missing or damaged deliveries. TODO: Describe the investigation process and available remedies; refer customers to the Refunds policy.",
          },
        ],
      ),
      refunds: template(
        "en",
        "Returns, Refunds & Cancellations",
        "Returns for goods and cancellation or rescheduling of bookings.",
        [
          {
            id: "returns",
            title: "Physical returns",
            body: "Contact {{contactEmail}} at {{legalName}}, {{address}}, to request assistance. TODO: Set the return window, condition requirements, return address, shipping costs and exceptions consistent with applicable consumer rights.",
          },
          {
            id: "refunds",
            title: "Refunds and digital purchases",
            body: "TODO: Describe eligibility, refund methods and processing periods for physical and digital products. Explain any legally permitted exceptions before the purchase.",
          },
          {
            id: "bookings",
            title: "Booking cancellation and rescheduling",
            body: "TODO: State the cancellation and rescheduling cutoff, no-show rules, merchant cancellations and refund conditions for sessions. These terms must match the booking rules actually enforced by the application.",
          },
        ],
      ),
      accessibility: template(
        "en",
        "Accessibility Statement",
        "Accessibility information and assistance channels.",
        [
          {
            id: "assistance",
            title: "Request assistance",
            body: "Contact {{legalName}} at {{contactEmail}} or {{phone}}, or write to {{address}}, if you encounter a barrier using the store or completing a purchase.",
          },
          {
            id: "status",
            title: "Known limitations and review",
            body: "TODO: Describe tested accessibility features, known limitations, alternative ways to obtain service, and the date and scope of the latest accessibility review. Do not claim certification or full conformance without evidence.",
          },
          {
            id: "feedback",
            title: "Feedback process",
            body: "TODO: Explain how accessibility reports are acknowledged and investigated, expected response times and escalation options.",
          },
        ],
        ["phone"],
      ),
    },
    "es-MX": {
      privacy: template(
        "es-MX",
        "Aviso de Privacidad",
        "Cómo trata el comercio los datos personales.",
        [
          {
            id: "controller",
            title: "Responsable y contacto",
            body: "{{legalName}}, con domicilio en {{address}}, es el comercio responsable de las prácticas aquí descritas. Consultas y solicitudes de privacidad: {{privacyEmail}}. Atención general: {{contactEmail}}.",
          },
          {
            id: "information",
            title: "Datos y finalidades",
            body: "TODO: Enumera los datos de contacto, cuenta, pedidos, referencias de pago y reservas que realmente se recaban, sus fuentes y cada finalidad. Distingue los datos necesarios para entregar una compra de la publicidad o analítica opcionales.",
          },
          {
            id: "sharing-retention",
            title: "Proveedores y conservación",
            body: "TODO: Identifica los destinatarios de pagos, entregas, correo, alojamiento y otros servicios, las transferencias pertinentes, las medidas de seguridad y los plazos de conservación y eliminación. No afirmes que nunca se comparten datos si un proveedor los recibe.",
          },
          {
            id: "rights",
            title: "Solicitudes y cambios",
            body: "Escribe a {{privacyEmail}} para consultar sobre acceso, rectificación, eliminación o retiro de consentimientos opcionales. TODO: Describe los derechos aplicables, la verificación de identidad, los plazos de respuesta y el aviso de cambios.",
          },
        ],
        ["privacyEmail"],
      ),
      "privacy-simplified": template(
        "es-MX",
        "Aviso de Privacidad Simplificado",
        "Un aviso breve para los puntos de recolección de datos.",
        [
          {
            id: "controller",
            title: "Comercio y contacto",
            body: "{{legalName}} tiene su domicilio en {{address}}. Para consultas sobre datos personales, escribe a {{privacyEmail}}.",
          },
          {
            id: "purposes",
            title: "Para qué se solicitan los datos",
            body: "TODO: Indica las finalidades de este punto de recolección, cuáles son opcionales y cómo rechazarlas o retirar el consentimiento. El aviso integral está disponible en el enlace de privacidad de la tienda.",
          },
        ],
        ["privacyEmail"],
      ),
      terms: template(
        "es-MX",
        "Términos y Condiciones",
        "Condiciones para adquirir productos y reservar servicios.",
        [
          {
            id: "merchant",
            title: "Comercio y atención",
            body: "Las compras son ofrecidas por {{legalName}}, {{address}}. Consultas o reclamaciones: {{contactEmail}} o {{phone}}.",
          },
          {
            id: "orders",
            title: "Pedidos, precios y pagos",
            body: "TODO: Describe cuándo se formaliza un pedido, los medios de pago, monedas, impuestos, gastos de entrega y confirmaciones. El costo total y las restricciones pertinentes deben informarse antes de la compra.",
          },
          {
            id: "fulfillment",
            title: "Productos, artículos digitales y reservas",
            body: "TODO: Describe la entrega física, el acceso digital, el alcance de los servicios, los requisitos de reserva y las condiciones de cancelación o cambio. Remite a las políticas de Envíos y Reembolsos.",
          },
          {
            id: "disputes",
            title: "Reclamaciones y derechos",
            body: "Para recibir ayuda, escribe a {{contactEmail}}. TODO: Define la atención de reclamaciones, jurisdicción y derechos obligatorios del consumidor sin pretender renunciar a derechos irrenunciables.",
          },
        ],
        ["phone"],
      ),
      cookies: template(
        "es-MX",
        "Política de Cookies",
        "Cookies y almacenamiento similar utilizados por esta tienda.",
        [
          {
            id: "essential",
            title: "Funciones esenciales",
            body: "{{legalName}} utiliza funciones de sesión y carrito para prestar el servicio. TODO: Enumera las cookies o claves de almacenamiento reales, sus finalidades, proveedores y duración.",
          },
          {
            id: "optional",
            title: "Almacenamiento opcional y preferencias",
            body: "Utiliza el control de preferencias de cookies para revisar tus elecciones. TODO: Enumera las herramientas opcionales de analítica o publicidad, explica cómo se respeta el consentimiento y elimina categorías no utilizadas. Contacto de privacidad: {{privacyEmail}}.",
          },
        ],
        ["privacyEmail"],
      ),
      shipping: template(
        "es-MX",
        "Política de Envíos",
        "Información de entrega para compras físicas y digitales.",
        [
          {
            id: "physical",
            title: "Entrega física",
            body: "Puedes contactar a {{legalName}} en {{address}} o {{contactEmail}}. TODO: Indica las regiones atendidas, preparación, estimaciones del transportista, costos, impuestos o aduanas y seguimiento. No prometas plazos que la tienda no pueda cumplir.",
          },
          {
            id: "digital",
            title: "Entrega digital y servicios",
            body: "TODO: Explica cómo se reciben las descargas y confirmaciones de reserva, sus límites de acceso y qué hacer si la entrega falla.",
          },
          {
            id: "problems",
            title: "Problemas de entrega",
            body: "Escribe a {{contactEmail}} por entregas retrasadas, perdidas o dañadas. TODO: Describe la investigación y soluciones disponibles; remite a la política de Reembolsos.",
          },
        ],
      ),
      refunds: template(
        "es-MX",
        "Devoluciones, Reembolsos y Cancelaciones",
        "Devoluciones de productos y cancelación o cambio de reservas.",
        [
          {
            id: "returns",
            title: "Devoluciones físicas",
            body: "Solicita ayuda a {{contactEmail}}, de {{legalName}}, {{address}}. TODO: Define el plazo de devolución, condiciones del producto, dirección, gastos y excepciones de acuerdo con los derechos aplicables.",
          },
          {
            id: "refunds",
            title: "Reembolsos y compras digitales",
            body: "TODO: Describe los requisitos, medios y plazos de reembolso para productos físicos y digitales. Explica antes de la compra las excepciones permitidas por la ley.",
          },
          {
            id: "bookings",
            title: "Cancelación y cambio de reservas",
            body: "TODO: Indica el límite para cancelar o reprogramar, las reglas de inasistencia, las cancelaciones del comercio y los reembolsos de sesiones. Deben coincidir con las reglas que aplica la aplicación.",
          },
        ],
      ),
      accessibility: template(
        "es-MX",
        "Declaración de Accesibilidad",
        "Información de accesibilidad y canales de asistencia.",
        [
          {
            id: "assistance",
            title: "Solicitar asistencia",
            body: "Contacta a {{legalName}} en {{contactEmail}} o {{phone}}, o escribe a {{address}}, si encuentras una barrera para utilizar la tienda o completar una compra.",
          },
          {
            id: "status",
            title: "Limitaciones y revisión",
            body: "TODO: Describe las funciones de accesibilidad probadas, limitaciones conocidas, alternativas de atención y fecha y alcance de la última revisión. No afirmes certificación ni conformidad total sin evidencia.",
          },
          {
            id: "feedback",
            title: "Atención de comentarios",
            body: "TODO: Explica cómo se reciben e investigan los reportes de accesibilidad, los plazos de respuesta y las opciones de seguimiento.",
          },
        ],
        ["phone"],
      ),
    },
  },
};
