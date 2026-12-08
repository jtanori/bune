import React from "react";
import type { LegalIdentity } from "@/modules/compliance/types";

/** Kept outside the replaceable footer slot so themes cannot hide MX disclosures. */
export function StatutoryIdentity({
  identity,
  label,
  pending,
  unavailableNotice,
}: {
  identity: LegalIdentity;
  label: string;
  pending: string;
  unavailableNotice?: string;
}) {
  const value = (text: string) => text || pending;
  const url = (text: string) =>
    /^https?:\/\//i.test(text) ? (
      <a
        className="text-fg-link underline underline-offset-2 hover:text-fg-link-hover"
        href={text}
        rel="noopener noreferrer"
      >
        {text}
      </a>
    ) : (
      value(text)
    );
  return (
    <section
      aria-label={label}
      data-testid="mx-statutory-identity"
      className="border-t-control border-border-subtle bg-surface-muted px-page-x py-5 text-sm text-fg-muted"
    >
      <div className="mx-auto flex max-w-wide flex-col gap-1">
        <h2 className="mb-2 font-semibold text-fg-default">{label}</h2>
        {unavailableNotice && (
          <p role="status" data-testid="legal-identity-unavailable" className="text-status-warning">
            {unavailableNotice}
          </p>
        )}
        <p>
          {value(identity.legalName)} · {value(identity.tradeName)} · RFC: {value(identity.taxId)}
        </p>
        <p>{value(identity.address)}</p>
        <p>
          {value(identity.phone)} · {value(identity.contactEmail)}
        </p>
        <p>{url(identity.website)}</p>
        <p>
          {value(identity.consumerAuthority)} · {url(identity.consumerAuthorityUrl)}
        </p>
      </div>
    </section>
  );
}
