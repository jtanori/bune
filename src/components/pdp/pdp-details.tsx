import React, { useState } from "react";
import { useTranslations } from "next-intl";

export interface PdpDetailsProps {
  product: {
    description: string;
    attributes?: Readonly<Record<string, string>>;
  };
  region: "specifications" | "supplemental";
}

/** Product facts and trust/disclosure content; contains no commerce mutations. */
export function PdpDetails({ product, region }: PdpDetailsProps) {
  const t = useTranslations("pdp");
  const [openAccordion, setOpenAccordion] = useState("desc");

  if (region === "specifications") {
    if (!product.attributes || Object.keys(product.attributes).length === 0) return null;
    return (
      <section className="mt-8" data-testid="product-attributes">
        <h2 className="text-xs font-bold uppercase tracking-wider text-fg-default">{t("specTitle")}</h2>
        <dl className="mt-3 grid grid-cols-1 gap-x-8 gap-y-2 sm:grid-cols-2">
          {Object.entries(product.attributes).map(([key, value]) => (
            <div key={key} className="flex items-baseline justify-between gap-4 border-b border-border-subtle pb-1.5">
              <dt className="text-xs font-medium text-fg-muted">{key}</dt>
              <dd className="text-sm font-medium text-fg-default">{value}</dd>
            </div>
          ))}
        </dl>
      </section>
    );
  }

  const sections = [
    { id: "desc", title: t("description"), body: product.description },
    { id: "spec", title: t("specTitle"), body: t("specBody") },
    { id: "ship", title: t("shippingTitle"), body: t("shippingBody") },
  ];

  return (
    <section className="mt-6" aria-label={t("description")}>
      <div className="grid grid-cols-3 gap-2 border-y border-border-subtle py-4 text-center text-xs text-fg-muted">
        <div>✓ {t("trustFastShipping")}</div>
        <div>✓ {t("trustSecurePayment")}</div>
        <div>✓ {t("trustEasyReturns")}</div>
      </div>
      <div className="mt-6 divide-y divide-border-subtle">
        {sections.map((section) => (
          <div key={section.id} className="py-3">
            <button
              type="button"
              onClick={() => setOpenAccordion(openAccordion === section.id ? "" : section.id)}
              aria-expanded={openAccordion === section.id}
              className="flex w-full items-center justify-between text-left text-sm font-bold text-fg-default"
            >
              <span>{section.title}</span>
              <span aria-hidden="true">{openAccordion === section.id ? "−" : "+"}</span>
            </button>
            {openAccordion === section.id ? (
              <p className="mt-2 text-xs leading-relaxed text-fg-muted">{section.body}</p>
            ) : null}
          </div>
        ))}
      </div>
    </section>
  );
}
