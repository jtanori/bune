export const DYNAMIC_KEY_ALLOWLIST: RegExp[] = [
  // Intentionally empty: prefer exhaustive literal mappings over dynamic keys.
];

export interface ScanResult {
  missing: string[];
  dynamic: string[];
}

function resolveKey(namespace: string | null, key: string): string {
  return namespace ? `${namespace}.${key}` : key;
}

/**
 * Statically resolves next-intl translator calls in one source file and reports
 * keys that do not exist in the catalog. Tracks per-variable namespace bindings
 * (t, bookingT, ...), supports the getTranslations object form, t.rich, and
 * no-namespace bindings (full dotted keys).
 */
export function scanSourceForUnresolvedKeys(
  source: string,
  flatKeys: Set<string>,
  allowDynamic: RegExp[] = DYNAMIC_KEY_ALLOWLIST
): ScanResult {
  const bindings = new Map<string, string | null>();
  const bindingRe =
    /const\s+(\w+)\s*=\s*(?:await\s+)?(?:useTranslations|getTranslations)\(([^)]*)\)/g;

  let binding: RegExpExecArray | null;
  while ((binding = bindingRe.exec(source)) !== null) {
    const [, variable, args] = binding;
    if (!variable) continue;

    const trimmed = (args ?? "").trim();
    if (trimmed.length === 0) {
      bindings.set(variable, null);
      continue;
    }

    const direct = trimmed.match(/^["']([^"']+)["']$/);
    if (direct?.[1]) {
      bindings.set(variable, direct[1]);
      continue;
    }

    const objectNamespace = trimmed.match(/namespace:\s*["']([^"']+)["']/);
    if (objectNamespace?.[1]) bindings.set(variable, objectNamespace[1]);
  }

  const missing: string[] = [];
  const dynamic: string[] = [];

  for (const [variable, namespace] of bindings) {
    const escaped = variable.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const literalRe = new RegExp(`\\b${escaped}\\s*\\(\\s*["']([^"']+)["']`, "g");
    const richRe = new RegExp(`\\b${escaped}\\.rich\\(\\s*["']([^"']+)["']`, "g");
    const templateRe = new RegExp(`\\b${escaped}\\s*\\(\\s*\`([^\`]+)\``, "g");

    for (const re of [literalRe, richRe]) {
      let match: RegExpExecArray | null;
      while ((match = re.exec(source)) !== null) {
        const key = match[1];
        if (!key) continue;
        const fullKey = resolveKey(namespace, key);
        if (!flatKeys.has(fullKey)) missing.push(`${variable} -> ${fullKey}`);
      }
    }

    let template: RegExpExecArray | null;
    while ((template = templateRe.exec(source)) !== null) {
      const expression = template[1] ?? "";
      if (!allowDynamic.some((pattern) => pattern.test(expression))) {
        dynamic.push(`${variable} -> \`${expression}\` (namespace: ${namespace ?? "none"})`);
      }
    }
  }

  return { missing, dynamic };
}
