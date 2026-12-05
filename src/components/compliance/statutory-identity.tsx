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
      <a className="underline" href={text} rel="noopener noreferrer">
        {text}
      </a>
    ) : (
      value(text)
    );
  return (
    <section
      aria-label={label}
      data-testid="mx-statutory-identity"
      className="border-t bg-zinc-50 px-6 py-5 text-sm text-zinc-700"
    >
      <div className="mx-auto max-w-7xl space-y-1">
        <h2 className="mb-2 font-semibold">{label}</h2>
        {unavailableNotice && (
          <p role="status" data-testid="legal-identity-unavailable">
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
