import {
  OPTION_TEXT_MAX_LENGTH,
  type OptionDefinition,
  type ResolvedSelectedOption,
  type SelectedOptionsInput,
} from "./types";

/**
 * Purchase-time customization helpers (ISS-115).
 *
 * Pure module — no database imports, so unit tests can exercise validation,
 * delta pricing and line-merge keying without infrastructure. The DB loader
 * for option definitions lives in the catalog service.
 *
 * Money rule: price deltas are computed from `product_option_values`
 * definitions only. Client input may reference a value id or supply free
 * text; it can never carry a price.
 */

export type InvalidOptionSelectionCode =
  | "UNKNOWN_OPTION"
  | "INVALID_VALUE"
  | "MISSING_REQUIRED"
  | "INVALID_TEXT";

export class InvalidOptionSelectionError extends Error {
  readonly code: InvalidOptionSelectionCode;

  constructor(code: InvalidOptionSelectionCode, message: string) {
    super(message);
    this.name = "InvalidOptionSelectionError";
    this.code = code;
  }
}

/**
 * Validates client-supplied selections against the product's option
 * definitions and returns a normalized copy (free text trimmed).
 *
 * Throws `InvalidOptionSelectionError` when:
 * - a selection references an unknown option id;
 * - a select/checkbox selection references a value that does not belong to
 *   its option;
 * - a required option is missing;
 * - text selection is empty or exceeds `OPTION_TEXT_MAX_LENGTH` after trim.
 */
export function normalizeSelections(
  definitions: OptionDefinition[],
  selections: SelectedOptionsInput
): SelectedOptionsInput {
  const byId = new Map(definitions.map((def) => [def.id, def]));
  const normalized: SelectedOptionsInput = {};

  for (const [optionId, selection] of Object.entries(selections)) {
    const definition = byId.get(optionId);
    if (!definition) {
      throw new InvalidOptionSelectionError(
        "UNKNOWN_OPTION",
        `Option ${optionId} does not belong to this product`
      );
    }

    if ("text" in selection) {
      if (definition.type !== "text") {
        throw new InvalidOptionSelectionError(
          "INVALID_VALUE",
          `Option "${definition.name}" does not accept free text`
        );
      }
      const text = selection.text.trim();
      if (text.length === 0 || text.length > OPTION_TEXT_MAX_LENGTH) {
        throw new InvalidOptionSelectionError(
          "INVALID_TEXT",
          `Custom text for option "${definition.name}" must be 1-${OPTION_TEXT_MAX_LENGTH} characters`
        );
      }
      normalized[optionId] = { text };
      continue;
    }

    if ("valueId" in selection) {
      if (definition.type === "text") {
        throw new InvalidOptionSelectionError(
          "INVALID_VALUE",
          `Option "${definition.name}" does not accept value selections`
        );
      }
      const value = definition.values.find((v) => v.id === selection.valueId);
      if (!value) {
        throw new InvalidOptionSelectionError(
          "INVALID_VALUE",
          `Value ${selection.valueId} does not belong to option "${definition.name}"`
        );
      }
      normalized[optionId] = { valueId: value.id };
      continue;
    }

    throw new InvalidOptionSelectionError(
      "INVALID_VALUE",
      `Selection for option "${definition.name}" is missing a value or text`
    );
  }

  for (const definition of definitions) {
    if (definition.required && !normalized[definition.id]) {
      throw new InvalidOptionSelectionError(
        "MISSING_REQUIRED",
        `Option "${definition.name}" is required`
      );
    }
  }

  return normalized;
}

/**
 * Resolves normalized selections into display/snapshot records, ordered by
 * the option definitions' sort order. Selections referencing definitions
 * that no longer exist are skipped (defensive read path; writes are gated by
 * `normalizeSelections`).
 */
export function resolveSelections(
  definitions: OptionDefinition[],
  selections: SelectedOptionsInput
): ResolvedSelectedOption[] {
  const resolved: ResolvedSelectedOption[] = [];

  for (const definition of definitions) {
    const selection = selections[definition.id];
    if (!selection) continue;

    if ("text" in selection) {
      resolved.push({
        optionId: definition.id,
        optionName: definition.name,
        valueType: definition.type,
        text: selection.text,
        priceDeltaInCents: 0,
      });
      continue;
    }

    if ("valueId" in selection) {
      const value = definition.values.find((v) => v.id === selection.valueId);
      if (!value) continue;
      resolved.push({
        optionId: definition.id,
        optionName: definition.name,
        valueType: definition.type,
        valueLabel: value.value,
        priceDeltaInCents: value.priceDeltaInCents,
      });
    }
  }

  return resolved;
}

/** Sum of per-unit price deltas from resolved selections (server-computed). */
export function computeOptionsDeltaInCents(
  resolved: ResolvedSelectedOption[]
): number {
  return resolved.reduce((sum, option) => sum + option.priceDeltaInCents, 0);
}

/**
 * Stable string key for cart-line merging: the same variant with identical
 * (normalized) selections merges into one line; different selections produce
 * distinct lines. Key order in the selections record is irrelevant.
 */
export function stableSelectionsKey(selections: SelectedOptionsInput): string {
  return JSON.stringify(
    Object.entries(selections)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([key, selection]) =>
        "text" in selection
          ? [key, "text", selection.text]
          : [key, "valueId", selection.valueId]
      )
  );
}
