/**
 * Marketing prompt draft builder (ISS-116).
 *
 * PURE module — no DB, no Next.js, no network, no LLM. Given a product's
 * current fields it deterministically composes a fixed set of copy/media
 * prompt drafts the merchant pastes into their tool of choice (ChatGPT,
 * Claude, a design tool). The starter stays offline and deterministic
 * (PRMPT-AC-03).
 *
 * Design notes:
 * - Stable output: the same input always yields the same 5 drafts in the same
 *   order with the same ids (unit-tested via snapshot). Attribute keys and
 *   variant names are sorted so jsonb/storage ordering never leaks into output.
 * - Locale-aware: every template exists for `en` and `es-MX` (PRMPT-AC-05).
 * - Field inclusion: `attributes` (ISS-113) and customization `options`
 *   (ISS-115) are woven in when present; sale pricing
 *   (`compareAtPriceInCents` strictly above `priceInCents`) yields an urgency
 *   variant (PRMPT-AC-02).
 * - Empty-input safe: missing description/attributes/options fall back to
 *   locale-appropriate placeholders rather than emitting `undefined`/blank.
 */

export type PromptLocale = "en" | "es-MX";

export interface MarketingPromptVariantInput {
  name: string;
  priceInCents: number;
  compareAtPriceInCents?: number | null;
  /** Optional; defaults to USD when omitted. */
  currency?: string;
}

export interface MarketingPromptOptionInput {
  name: string;
  type: "select" | "text" | "checkbox";
  /** Value labels; empty for free-text options. */
  values: string[];
}

export interface ProductPromptInput {
  title: string;
  description?: string | null;
  /** Public, filterable specs (ISS-113). */
  attributes?: Record<string, string> | null;
  productType?: string | null;
  variants?: MarketingPromptVariantInput[];
  /** Purchase-time customization options (ISS-115). */
  customOptions?: MarketingPromptOptionInput[];
}

export interface MarketingPromptDraft {
  id: string;
  title: string;
  prompt: string;
  copyHint?: string;
}

export const MARKETING_PROMPT_IDS = [
  "seo-meta-description",
  "short-ad-copy",
  "long-form-description",
  "email-announcement",
  "bullet-features",
] as const;

const CURRENCY_SYMBOLS: Record<string, string> = {
  USD: "$",
  MXN: "MX$",
  EUR: "€",
  CAD: "CA$",
};

function formatPrice(cents: number, currency = "USD"): string {
  const symbol = CURRENCY_SYMBOLS[currency] ?? `${currency} `;
  return `${symbol}${(cents / 100).toFixed(2)}`;
}

/** Deterministic "a, b, and c" / "a, b y c" list joining. */
function joinList(items: string[], locale: PromptLocale): string {
  const clean = items.map((i) => i.trim()).filter((i) => i.length > 0);
  if (clean.length === 0) return "";
  if (clean.length === 1) return clean[0]!;
  const conjunction = locale === "en" ? "and" : "y";
  return `${clean.slice(0, -1).join(", ")} ${conjunction} ${clean[clean.length - 1]}`;
}

/** Internal computed context shared by every template. */
interface PromptContext {
  title: string;
  description: string;
  hasDescription: boolean;
  attributes: Array<[string, string]>;
  hasAttributes: boolean;
  attributesPhrase: string;
  variantNames: string[];
  hasVariants: boolean;
  fromPrice: string | null;
  onSale: boolean;
  salePrice: string | null;
  comparePrice: string | null;
  personalizationNames: string[];
  hasPersonalization: boolean;
  productTypeLabel: string;
}

function buildContext(input: ProductPromptInput, locale: PromptLocale): PromptContext {
  const t = (en: string, es: string) => (locale === "en" ? en : es);

  const title = input.title?.trim() || t("Untitled product", "Producto sin título");
  const description = input.description?.trim() || "";
  const hasDescription = description.length > 0;

  // Sort attribute keys for deterministic output regardless of jsonb order.
  const rawAttributes = input.attributes ?? {};
  const attributes: Array<[string, string]> = Object.entries(rawAttributes)
    .map(([key, value]) => [key.trim(), String(value ?? "").trim()] as [string, string])
    .filter(([key, value]) => key.length > 0 && value.length > 0)
    .sort((a, b) => a[0].localeCompare(b[0]));
  const hasAttributes = attributes.length > 0;
  const attributesPhrase = attributes.map(([key, value]) => `${key}: ${value}`).join(", ");

  const variants = [...(input.variants ?? [])]
    .filter((v) => v && typeof v.name === "string")
    .sort((a, b) => a.name.localeCompare(b.name));
  const variantNames = variants.map((v) => v.name.trim()).filter((n) => n.length > 0);
  const hasVariants = variantNames.length > 0;

  // "from" price = lowest variant price; sale = any variant discounted.
  let fromPrice: string | null = null;
  if (variants.length > 0) {
    const cheapest = variants.reduce((min, v) =>
      v.priceInCents < min.priceInCents ? v : min,
    );
    fromPrice = formatPrice(cheapest.priceInCents, cheapest.currency);
  }
  const saleVariant = variants.find(
    (v) =>
      v.compareAtPriceInCents != null &&
      Number.isFinite(v.compareAtPriceInCents) &&
      (v.compareAtPriceInCents as number) > v.priceInCents,
  );
  const onSale = Boolean(saleVariant);
  const salePrice = saleVariant
    ? formatPrice(saleVariant.priceInCents, saleVariant.currency)
    : null;
  const comparePrice = saleVariant
    ? formatPrice(saleVariant.compareAtPriceInCents as number, saleVariant.currency)
    : null;

  const customOptions = (input.customOptions ?? []).filter((o) => o?.name?.trim());
  const personalizationNames = customOptions
    .map((o) => o.name.trim())
    .sort((a, b) => a.localeCompare(b));
  const hasPersonalization = personalizationNames.length > 0;

  const productTypeLabel =
    input.productType?.trim() || t("product", "producto");

  return {
    title,
    description,
    hasDescription,
    attributes,
    hasAttributes,
    attributesPhrase,
    variantNames,
    hasVariants,
    fromPrice,
    onSale,
    salePrice,
    comparePrice,
    personalizationNames,
    hasPersonalization,
    productTypeLabel,
  };
}

// ---------------------------------------------------------------------------
// Locale templates. Each returns the 5 drafts in stable order.
// ---------------------------------------------------------------------------

type Templates = {
  draftTitles: Record<(typeof MARKETING_PROMPT_IDS)[number], string>;
  seo: (c: PromptContext) => string;
  seoHint: string;
  ad: (c: PromptContext) => string;
  adHint: string;
  long: (c: PromptContext) => string;
  longHint: string;
  email: (c: PromptContext) => string;
  emailHint: string;
  bullets: (c: PromptContext) => string;
  bulletsHint: string;
};

const EN_TEMPLATES: Templates = {
  draftTitles: {
    "seo-meta-description": "SEO meta description",
    "short-ad-copy": "Short ad copy (social caption)",
    "long-form-description": "Long-form description (marketplace listing)",
    "email-announcement": "Email announcement blurb",
    "bullet-features": "Bullet feature list (PDP / spec block)",
  },
  seoHint: "Keep it under 155 characters.",
  seo: (c) =>
    [
      `Write an SEO meta description for the product "${c.title}".`,
      c.hasDescription ? `Product context: ${c.description}` : null,
      c.hasAttributes ? `Key specs: ${c.attributesPhrase}.` : null,
      c.hasPersonalization
        ? `Mention that customers can personalize it (${joinList(c.personalizationNames, "en")}).`
        : null,
      c.onSale && c.salePrice && c.comparePrice
        ? `Include the sale: now ${c.salePrice}, originally ${c.comparePrice}.`
        : null,
      c.fromPrice ? `Reference pricing from ${c.fromPrice}.` : null,
      "Return only the meta description text, under 155 characters, no quotes or markdown.",
    ]
      .filter(Boolean)
      .join(" "),
  adHint: "One or two punchy sentences for social.",
  ad: (c) =>
    [
      `Write a short, punchy social-media ad caption for "${c.title}".`,
      c.hasDescription ? `Use this as inspiration: ${c.description}` : null,
      c.onSale
        ? `It's on sale — create urgency (now ${c.salePrice}, was ${c.comparePrice}).`
        : null,
      c.hasPersonalization
        ? `Note that it can be personalized (${joinList(c.personalizationNames, "en")}).`
        : null,
      c.fromPrice ? `Price starts at ${c.fromPrice}.` : null,
      "Keep it under 280 characters, energetic, and end with a call to action. No hashtags unless asked.",
    ]
      .filter(Boolean)
      .join(" "),
  longHint: "2-3 paragraphs for a marketplace listing.",
  long: (c) =>
    [
      `Rewrite this product description as an engaging, benefit-led marketplace listing for "${c.title}".`,
      c.hasDescription ? `Original description: ${c.description}` : "No original description is available — infer benefits from the specs below.",
      c.hasAttributes ? `Incorporate these specs naturally: ${c.attributesPhrase}.` : null,
      c.hasVariants ? `Available options: ${joinList(c.variantNames, "en")}.` : null,
      c.hasPersonalization
        ? `Highlight that buyers can personalize it with ${joinList(c.personalizationNames, "en")}.`
        : null,
      c.onSale
        ? `Mention the current sale (${c.salePrice}, originally ${c.comparePrice}).`
        : null,
      c.fromPrice ? `Prices start at ${c.fromPrice}.` : null,
      "Write 2-3 short paragraphs in clear, persuasive prose. No bullet lists, no markdown headings.",
    ]
      .filter(Boolean)
      .join(" "),
  emailHint: "Subject line + one-paragraph body.",
  email: (c) =>
    [
      `Write a short email announcement introducing "${c.title}" to our subscribers.`,
      c.hasDescription ? `Product context: ${c.description}` : null,
      c.onSale
        ? `Lead with the sale: now ${c.salePrice} (was ${c.comparePrice}) — create a sense of urgency.`
        : null,
      c.hasPersonalization
        ? `Mention personalization options (${joinList(c.personalizationNames, "en")}).`
        : null,
      c.fromPrice ? `Include the starting price of ${c.fromPrice}.` : null,
      "Provide a subject line on the first line, then a single friendly paragraph with a call to action. Under 120 words.",
    ]
      .filter(Boolean)
      .join(" "),
  bulletsHint: "5-7 scannable bullets.",
  bullets: (c) =>
    [
      `Create a bulleted feature list for the product detail page of "${c.title}" (a ${c.productTypeLabel}).`,
      c.hasAttributes
        ? `Turn these specs into customer-facing bullets: ${c.attributesPhrase}.`
        : "No specs are available — derive concise benefit bullets from the product name and type.",
      c.hasVariants ? `Mention the available options: ${joinList(c.variantNames, "en")}.` : null,
      c.hasPersonalization
        ? `Add a bullet noting personalization (${joinList(c.personalizationNames, "en")}).`
        : null,
      c.onSale ? `Add a bullet highlighting the sale price (${c.salePrice}).` : null,
      "Return 5-7 short bullets, one per line, each starting with '- '. Benefit-focused, no full sentences.",
    ]
      .filter(Boolean)
      .join(" "),
};

const ES_TEMPLATES: Templates = {
  draftTitles: {
    "seo-meta-description": "Meta descripción SEO",
    "short-ad-copy": "Copy publicitario corto (caption social)",
    "long-form-description": "Descripción larga (listing de marketplace)",
    "email-announcement": "Aviso de correo electrónico",
    "bullet-features": "Lista de beneficios (PDP / bloque de specs)",
  },
  seoHint: "Mantenla por debajo de 155 caracteres.",
  seo: (c) =>
    [
      `Escribe una meta descripción SEO para el producto "${c.title}".`,
      c.hasDescription ? `Contexto del producto: ${c.description}` : null,
      c.hasAttributes ? `Especificaciones clave: ${c.attributesPhrase}.` : null,
      c.hasPersonalization
        ? `Menciona que puede personalizarse (${joinList(c.personalizationNames, "es-MX")}).`
        : null,
      c.onSale && c.salePrice && c.comparePrice
        ? `Incluye la oferta: ahora ${c.salePrice}, antes ${c.comparePrice}.`
        : null,
      c.fromPrice ? `Menciona precios desde ${c.fromPrice}.` : null,
      "Devuelve solo el texto de la meta descripción, menos de 155 caracteres, sin comillas ni markdown.",
    ]
      .filter(Boolean)
      .join(" "),
  adHint: "Una o dos frases con gancho para redes.",
  ad: (c) =>
    [
      `Escribe un caption corto y con gancho para redes sociales del producto "${c.title}".`,
      c.hasDescription ? `Úsalo como inspiración: ${c.description}` : null,
      c.onSale
        ? `Está en oferta — crea urgencia (ahora ${c.salePrice}, antes ${c.comparePrice}).`
        : null,
      c.hasPersonalization
        ? `Indica que se puede personalizar (${joinList(c.personalizationNames, "es-MX")}).`
        : null,
      c.fromPrice ? `El precio desde ${c.fromPrice}.` : null,
      "Mantenlo debajo de 280 caracteres, con energía y termina con una llamada a la acción. Sin hashtags salvo que se pidan.",
    ]
      .filter(Boolean)
      .join(" "),
  longHint: "2-3 párrafos para un listing de marketplace.",
  long: (c) =>
    [
      `Reescribe esta descripción como un listing de marketplace atractivo y enfocado en beneficios para "${c.title}".`,
      c.hasDescription ? `Descripción original: ${c.description}` : "No hay descripción original — infiere los beneficios a partir de las especificaciones.",
      c.hasAttributes ? `Integra estas especificaciones de forma natural: ${c.attributesPhrase}.` : null,
      c.hasVariants ? `Opciones disponibles: ${joinList(c.variantNames, "es-MX")}.` : null,
      c.hasPersonalization
        ? `Destaca que puede personalizarse con ${joinList(c.personalizationNames, "es-MX")}.`
        : null,
      c.onSale ? `Menciona la oferta vigente (${c.salePrice}, antes ${c.comparePrice}).` : null,
      c.fromPrice ? `Los precios desde ${c.fromPrice}.` : null,
      "Escribe 2-3 párrafos cortos en prosa clara y persuasiva. Sin listas ni encabezados de markdown.",
    ]
      .filter(Boolean)
      .join(" "),
  emailHint: "Asunto + un párrafo.",
  email: (c) =>
    [
      `Escribe un correo corto anunciando "${c.title}" a nuestros suscriptores.`,
      c.hasDescription ? `Contexto del producto: ${c.description}` : null,
      c.onSale
        ? `Encabeza con la oferta: ahora ${c.salePrice} (antes ${c.comparePrice}) — crea urgencia.`
        : null,
      c.hasPersonalization
        ? `Menciona las opciones de personalización (${joinList(c.personalizationNames, "es-MX")}).`
        : null,
      c.fromPrice ? `Incluye el precio inicial de ${c.fromPrice}.` : null,
      "Escribe el asunto en la primera línea y luego un solo párrafo amable con una llamada a la acción. Menos de 120 palabras.",
    ]
      .filter(Boolean)
      .join(" "),
  bulletsHint: "5-7 bullets fáciles de escanear.",
  bullets: (c) =>
    [
      `Crea una lista de beneficios para la ficha del producto "${c.title}" (un/a ${c.productTypeLabel}).`,
      c.hasAttributes
        ? `Convierte estas especificaciones en bullets para el cliente: ${c.attributesPhrase}.`
        : "No hay especificaciones — deriva bullets breves y beneficiosos del nombre y tipo de producto.",
      c.hasVariants ? `Menciona las opciones disponibles: ${joinList(c.variantNames, "es-MX")}.` : null,
      c.hasPersonalization
        ? `Agrega un bullet sobre la personalización (${joinList(c.personalizationNames, "es-MX")}).`
        : null,
      c.onSale ? `Agrega un bullet destacando el precio de oferta (${c.salePrice}).` : null,
      "Devuelve 5-7 bullets cortos, uno por línea, cada uno empezando con '- '. Enfocados en beneficios, sin frases completas.",
    ]
      .filter(Boolean)
      .join(" "),
};

const TEMPLATES: Record<PromptLocale, Templates> = {
  en: EN_TEMPLATES,
  "es-MX": ES_TEMPLATES,
};

/**
 * Build the deterministic marketing prompt draft set for a product.
 * Always returns exactly 5 drafts in `MARKETING_PROMPT_IDS` order.
 */
export function buildMarketingPrompts(
  product: ProductPromptInput,
  locale: PromptLocale = "en",
): MarketingPromptDraft[] {
  const templates = TEMPLATES[locale] ?? EN_TEMPLATES;
  const ctx = buildContext(product, locale);

  return [
    {
      id: "seo-meta-description",
      title: templates.draftTitles["seo-meta-description"],
      prompt: templates.seo(ctx),
      copyHint: templates.seoHint,
    },
    {
      id: "short-ad-copy",
      title: templates.draftTitles["short-ad-copy"],
      prompt: templates.ad(ctx),
      copyHint: templates.adHint,
    },
    {
      id: "long-form-description",
      title: templates.draftTitles["long-form-description"],
      prompt: templates.long(ctx),
      copyHint: templates.longHint,
    },
    {
      id: "email-announcement",
      title: templates.draftTitles["email-announcement"],
      prompt: templates.email(ctx),
      copyHint: templates.emailHint,
    },
    {
      id: "bullet-features",
      title: templates.draftTitles["bullet-features"],
      prompt: templates.bullets(ctx),
      copyHint: templates.bulletsHint,
    },
  ];
}
