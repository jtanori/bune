import { isPlaceholder } from "./identity";
import type { LegalDocument, LegalIdentity, LegalLocale } from "./types";

/** Unknown/missing tokens stay observable to readiness, never raw in public text. */
export function interpolateLegalText(text: string, identity: LegalIdentity, locale: LegalLocale) {
  const unresolved = new Set<string>();
  const marker = locale === "es-MX" ? "[información pendiente]" : "[information pending]";
  const values: Record<string, string> = { ...identity, authority: identity.consumerAuthority };
  const rendered = text.replace(
    /\{\{([\s\S]*?)(\}\}|$)/g,
    (_match, raw: string, closing: string) => {
      if (!closing) {
        unresolved.add("malformed-token");
        return marker;
      }
      const token = raw.trim();
      const value = Object.hasOwn(values, token) ? values[token] : undefined;
      if (!value?.trim() || isPlaceholder(value)) {
        unresolved.add(token);
        return marker;
      }
      return value;
    },
  );
  return { text: rendered, unresolved: [...unresolved] };
}

/** Public footer/slot strings must not expose unresolved identity tokens either. */
export function interpolateLegalIdentity(
  identity: LegalIdentity,
  locale: LegalLocale,
): LegalIdentity {
  return Object.fromEntries(
    Object.entries(identity).map(([field, value]) => [
      field,
      interpolateLegalText(value, identity, locale).text,
    ]),
  ) as LegalIdentity;
}

export function interpolateLegalDocument(document: LegalDocument, identity: LegalIdentity) {
  const unresolved = new Set<string>();
  const render = (text: string) => {
    const result = interpolateLegalText(text, identity, document.locale);
    result.unresolved.forEach((token) => unresolved.add(token));
    return result.text;
  };
  const rendered = {
    ...document,
    title: render(document.title),
    summary: render(document.summary),
    sections: document.sections.map((section) => ({
      ...section,
      title: render(section.title),
      body: render(section.body),
    })),
  };
  return { document: rendered, unresolved: [...unresolved] };
}
