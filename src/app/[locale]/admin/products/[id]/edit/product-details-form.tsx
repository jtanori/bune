"use client";

import React, { useRef, useState, useTransition } from "react";
import { updateProductAction } from "@/app/actions/admin";

interface VariantRow {
  id?: string;
  name: string;
  sku: string;
  priceInCents: string;
  currency: string;
  compareAtPriceInCents: string;
  weightGrams: string;
  dimensionsJson: string;
  isActive: boolean;
  initialStock: string;
}

interface OptionValueRow {
  id?: string;
  value: string;
  priceDeltaInCents: string;
}

interface OptionRow {
  id?: string;
  name: string;
  type: "select" | "text" | "checkbox";
  required: boolean;
  values: OptionValueRow[];
}

interface AttributeRow {
  key: string;
  value: string;
}

export interface ProductDetailsFormProps {
  productId: string;
  locale: string;
  categories: Array<{ id: string; name: string }>;
  initial: {
    title: string;
    slug: string;
    description: string;
    productType: string;
    isArchived: boolean;
    categoryId: string | null;
    attributes: AttributeRow[];
    variants: VariantRow[];
    options: OptionRow[];
  };
  labels: {
    save: string;
    saving: string;
    detailsSection: string;
    title: string;
    slug: string;
    description: string;
    productType: string;
    category: string;
    noCategory: string;
    attributesSection: string;
    attributesHint: string;
    attrKey: string;
    attrValue: string;
    addAttribute: string;
    remove: string;
    variantsSection: string;
    variantsHint: string;
    variantName: string;
    sku: string;
    price: string;
    currency: string;
    compareAt: string;
    weightGrams: string;
    dimensions: string;
    active: string;
    inactive: string;
    initialStock: string;
    addVariant: string;
    optionsSection: string;
    optionsHint: string;
    optionName: string;
    optionType: string;
    required: string;
    addValue: string;
    addOption: string;
    valueLabel: string;
    valueDelta: string;
    typeSelect: string;
    typeText: string;
    typeCheckbox: string;
  };
}

const CURRENCIES = ["USD", "MXN", "EUR", "CAD"];
const OPTION_TYPES: Array<OptionRow["type"]> = ["select", "text", "checkbox"];

function numOrEmpty(v: string): number | null {
  const trimmed = v.trim();
  if (trimmed === "") return null;
  const n = Number(trimmed);
  return Number.isFinite(n) ? n : null;
}

function parseDims(v: string): Record<string, number> | null {
  const trimmed = v.trim();
  if (trimmed === "") return null;
  try {
    const parsed = JSON.parse(trimmed);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, number>;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Product edit form (ISS-117 DASH-P1-AC-03). Scalar fields are uncontrolled
 * (captured from the form on submit); attributes / variants / options are
 * state-controlled dynamic rows serialized to JSON hidden fields. Submits to
 * `updateProductAction` (server-side `catalog:manage` guard).
 */
export function ProductDetailsForm({
  productId,
  locale,
  categories,
  initial,
  labels,
}: ProductDetailsFormProps) {
  const formRef = useRef<HTMLFormElement>(null);
  const [pending, startTransition] = useTransition();
  const [attributes, setAttributes] = useState<AttributeRow[]>(initial.attributes);
  const [variants, setVariants] = useState<VariantRow[]>(initial.variants);
  const [options, setOptions] = useState<OptionRow[]>(initial.options);

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const base = formRef.current ? new FormData(formRef.current) : new FormData();

    const attributesRecord: Record<string, string> = {};
    for (const row of attributes) {
      const key = row.key.trim();
      if (key) attributesRecord[key] = row.value;
    }

    const variantsPayload = variants.map((v) => ({
      id: v.id,
      name: v.name.trim(),
      sku: v.sku.trim(),
      priceInCents: numOrEmpty(v.priceInCents) ?? 0,
      currency: v.currency,
      compareAtPriceInCents: numOrEmpty(v.compareAtPriceInCents),
      weightGrams: numOrEmpty(v.weightGrams),
      dimensionsJson: parseDims(v.dimensionsJson),
      isActive: v.isActive,
      initialStock: numOrEmpty(v.initialStock) ?? 0,
    }));

    const optionsPayload = options.map((o, index) => ({
      id: o.id,
      name: o.name.trim(),
      type: o.type,
      required: o.required,
      sortOrder: index,
      values: o.values.map((val, vIndex) => ({
        id: val.id,
        value: val.value.trim(),
        priceDeltaInCents: numOrEmpty(val.priceDeltaInCents) ?? 0,
        sortOrder: vIndex,
      })),
    }));

    base.set("productId", productId);
    base.set("locale", locale);
    base.set("attributes", JSON.stringify(attributesRecord));
    base.set("variants", JSON.stringify(variantsPayload));
    base.set("options", JSON.stringify(optionsPayload));

    startTransition(() => {
      void updateProductAction(base);
    });
  }

  const inputClass =
    "mt-1 block w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm shadow-sm focus:border-brand-primary focus:outline-none focus:ring-2 focus:ring-focus";
  const labelClass = "block text-sm font-medium text-neutral-700";

  return (
    <form ref={formRef} onSubmit={onSubmit} className="space-y-8" data-testid="product-details-form">
      <input type="hidden" name="productId" value={productId} />
      <input type="hidden" name="locale" value={locale} />

      {/* --- Details --- */}
      <section className="space-y-4">
        <h2 className="text-sm font-bold uppercase text-slate-500">{labels.detailsSection}</h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="title" className={labelClass}>{labels.title}</label>
            <input id="title" name="title" type="text" required defaultValue={initial.title} className={inputClass} />
          </div>
          <div>
            <label htmlFor="slug" className={labelClass}>{labels.slug}</label>
            <input id="slug" name="slug" type="text" required pattern="[a-z0-9-]+" defaultValue={initial.slug} className={inputClass} />
          </div>
        </div>
        <div>
          <label htmlFor="description" className={labelClass}>{labels.description}</label>
          <textarea id="description" name="description" rows={3} defaultValue={initial.description} className={inputClass} />
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="productType" className={labelClass}>{labels.productType}</label>
            <select id="productType" name="productType" defaultValue={initial.productType} className={inputClass}>
              {["physical", "digital", "booking", "service"].map((pt) => (
                <option key={pt} value={pt}>{pt}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="categoryId" className={labelClass}>{labels.category}</label>
            <select id="categoryId" name="categoryId" defaultValue={initial.categoryId ?? ""} className={inputClass}>
              <option value="">{labels.noCategory}</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>
        </div>
        <label className="inline-flex items-center gap-2 text-sm font-medium text-neutral-700">
          <input
            type="checkbox"
            name="isArchived"
            defaultChecked={initial.isArchived}
            className="h-4 w-4 rounded border-neutral-300"
          />
          {initial.isArchived ? labels.inactive : labels.active}
        </label>
      </section>

      {/* --- Attributes (ISS-113) --- */}
      <section className="space-y-3">
        <div>
          <h2 className="text-sm font-bold uppercase text-slate-500">{labels.attributesSection}</h2>
          <p className="text-[11px] text-slate-500">{labels.attributesHint}</p>
        </div>
        {attributes.map((row, index) => (
          <div key={index} className="flex items-center gap-2" data-testid="attribute-row">
            <input
              type="text"
              value={row.key}
              placeholder={labels.attrKey}
              onChange={(e) =>
                setAttributes((prev) => prev.map((r, i) => (i === index ? { ...r, key: e.target.value } : r)))
              }
              className={inputClass}
            />
            <input
              type="text"
              value={row.value}
              placeholder={labels.attrValue}
              onChange={(e) =>
                setAttributes((prev) => prev.map((r, i) => (i === index ? { ...r, value: e.target.value } : r)))
              }
              className={inputClass}
            />
            <button
              type="button"
              onClick={() => setAttributes((prev) => prev.filter((_, i) => i !== index))}
              className="shrink-0 rounded-md border border-red-300 px-2 py-1 text-xs font-semibold text-red-600 hover:bg-red-50"
            >
              {labels.remove}
            </button>
          </div>
        ))}
        <button
          type="button"
          onClick={() => setAttributes((prev) => [...prev, { key: "", value: "" }])}
          className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          + {labels.addAttribute}
        </button>
      </section>

      {/* --- Variants (ISS-113 sale/logistics) --- */}
      <section className="space-y-3">
        <div>
          <h2 className="text-sm font-bold uppercase text-slate-500">{labels.variantsSection}</h2>
          <p className="text-[11px] text-slate-500">{labels.variantsHint}</p>
        </div>
        {variants.map((variant, index) => (
          <div key={variant.id ?? `new-${index}`} className="space-y-2 rounded-lg border border-slate-200 p-3" data-testid="variant-row">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <input type="text" value={variant.name} placeholder={labels.variantName}
                onChange={(e) => setVariants((prev) => prev.map((r, i) => (i === index ? { ...r, name: e.target.value } : r)))}
                className={inputClass} />
              <input type="text" value={variant.sku} placeholder={labels.sku}
                onChange={(e) => setVariants((prev) => prev.map((r, i) => (i === index ? { ...r, sku: e.target.value } : r)))}
                className={inputClass} />
              <input type="number" min="0" value={variant.priceInCents} placeholder={labels.price}
                onChange={(e) => setVariants((prev) => prev.map((r, i) => (i === index ? { ...r, priceInCents: e.target.value } : r)))}
                className={inputClass} />
              <select value={variant.currency}
                onChange={(e) => setVariants((prev) => prev.map((r, i) => (i === index ? { ...r, currency: e.target.value } : r)))}
                className={inputClass}>
                {CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <input type="number" min="0" value={variant.compareAtPriceInCents} placeholder={labels.compareAt}
                onChange={(e) => setVariants((prev) => prev.map((r, i) => (i === index ? { ...r, compareAtPriceInCents: e.target.value } : r)))}
                className={inputClass} />
              <input type="number" min="0" value={variant.weightGrams} placeholder={labels.weightGrams}
                onChange={(e) => setVariants((prev) => prev.map((r, i) => (i === index ? { ...r, weightGrams: e.target.value } : r)))}
                className={inputClass} />
              <input type="text" value={variant.dimensionsJson} placeholder={labels.dimensions}
                onChange={(e) => setVariants((prev) => prev.map((r, i) => (i === index ? { ...r, dimensionsJson: e.target.value } : r)))}
                className={inputClass} />
              {!variant.id ? (
                <input type="number" min="0" value={variant.initialStock} placeholder={labels.initialStock}
                  onChange={(e) => setVariants((prev) => prev.map((r, i) => (i === index ? { ...r, initialStock: e.target.value } : r)))}
                  className={inputClass} />
              ) : (
                <label className="flex items-center gap-2 text-xs">
                  <input type="checkbox" checked={variant.isActive}
                    onChange={(e) => setVariants((prev) => prev.map((r, i) => (i === index ? { ...r, isActive: e.target.checked } : r)))}
                    className="h-4 w-4 rounded border-neutral-300" />
                  {variant.isActive ? labels.active : labels.inactive}
                </label>
              )}
            </div>
          </div>
        ))}
        <button
          type="button"
          onClick={() =>
            setVariants((prev) => [
              ...prev,
              { name: "", sku: "", priceInCents: "", currency: "USD", compareAtPriceInCents: "", weightGrams: "", dimensionsJson: "", isActive: true, initialStock: "0" },
            ])
          }
          className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          + {labels.addVariant}
        </button>
      </section>

      {/* --- Customization options (ISS-115) --- */}
      <section className="space-y-3">
        <div>
          <h2 className="text-sm font-bold uppercase text-slate-500">{labels.optionsSection}</h2>
          <p className="text-[11px] text-slate-500">{labels.optionsHint}</p>
        </div>
        {options.map((option, index) => (
          <div key={option.id ?? `new-opt-${index}`} className="space-y-2 rounded-lg border border-slate-200 p-3" data-testid="option-row">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <input type="text" value={option.name} placeholder={labels.optionName}
                onChange={(e) => setOptions((prev) => prev.map((r, i) => (i === index ? { ...r, name: e.target.value } : r)))}
                className={inputClass} />
              <select value={option.type}
                onChange={(e) => setOptions((prev) => prev.map((r, i) => (i === index ? { ...r, type: e.target.value as OptionRow["type"], values: e.target.value === "text" ? [] : r.values } : r)))}
                className={inputClass}>
                <option value="select">{labels.typeSelect}</option>
                <option value="text">{labels.typeText}</option>
                <option value="checkbox">{labels.typeCheckbox}</option>
              </select>
              <label className="flex items-center gap-2 text-xs">
                <input type="checkbox" checked={option.required}
                  onChange={(e) => setOptions((prev) => prev.map((r, i) => (i === index ? { ...r, required: e.target.checked } : r)))}
                  className="h-4 w-4 rounded border-neutral-300" />
                {labels.required}
              </label>
            </div>
            {option.type !== "text" && (
              <div className="space-y-1 pl-3">
                {option.values.map((val, vIndex) => (
                  <div key={val.id ?? `new-val-${vIndex}`} className="flex items-center gap-2">
                    <input type="text" value={val.value} placeholder={labels.valueLabel}
                      onChange={(e) => setOptions((prev) => prev.map((r, i) => (i === index ? { ...r, values: r.values.map((vv, vi) => (vi === vIndex ? { ...vv, value: e.target.value } : vv)) } : r)))}
                      className={inputClass} />
                    <input type="number" value={val.priceDeltaInCents} placeholder={labels.valueDelta}
                      onChange={(e) => setOptions((prev) => prev.map((r, i) => (i === index ? { ...r, values: r.values.map((vv, vi) => (vi === vIndex ? { ...vv, priceDeltaInCents: e.target.value } : vv)) } : r)))}
                      className={inputClass} />
                    <button type="button"
                      onClick={() => setOptions((prev) => prev.map((r, i) => (i === index ? { ...r, values: r.values.filter((_, vi) => vi !== vIndex) } : r)))}
                      className="shrink-0 rounded-md border border-red-300 px-2 py-1 text-xs font-semibold text-red-600 hover:bg-red-50">
                      {labels.remove}
                    </button>
                  </div>
                ))}
                <button type="button"
                  onClick={() => setOptions((prev) => prev.map((r, i) => (i === index ? { ...r, values: [...r.values, { value: "", priceDeltaInCents: "0" }] } : r)))}
                  className="rounded-md border border-slate-300 px-2 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-50">
                  + {labels.addValue}
                </button>
              </div>
            )}
          </div>
        ))}
        <button
          type="button"
          onClick={() => setOptions((prev) => [...prev, { name: "", type: "select", required: false, values: [{ value: "", priceDeltaInCents: "0" }] }])}
          className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          + {labels.addOption}
        </button>
      </section>

      <button
        type="submit"
        disabled={pending}
        data-testid="save-product"
        className="w-full rounded-xl bg-brand-primary px-6 py-3 text-sm font-semibold text-white shadow-sm hover:bg-brand-primary-hover disabled:opacity-60"
      >
        {pending ? labels.saving : labels.save}
      </button>
    </form>
  );
}
