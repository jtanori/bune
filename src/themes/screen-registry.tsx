import React, { type ComponentType, type ReactNode } from "react";
import { CommerceScreenDefault } from "@/components/surfaces/commerce-screen-defaults";
import type { CommerceScreenName, CommerceScreenPropsMap } from "./screen-contracts";

const screenRegistry = new Map<CommerceScreenName, ComponentType<any>>();

export function registerCommerceScreen<K extends CommerceScreenName>(
  screenName: K,
  component: ComponentType<CommerceScreenPropsMap[K]>
): void {
  screenRegistry.set(screenName, component as ComponentType<any>);
}

export function getCommerceScreen<K extends CommerceScreenName>(
  screenName: K
): ComponentType<CommerceScreenPropsMap[K]> | undefined {
  return screenRegistry.get(screenName) as ComponentType<CommerceScreenPropsMap[K]> | undefined;
}

export function clearCommerceScreens(): void {
  screenRegistry.clear();
}

export interface CommerceScreensPack {
  name: string;
  version: string;
  description?: string;
  author?: string;
  screens: Partial<{ [K in CommerceScreenName]: ComponentType<CommerceScreenPropsMap[K]> }>;
}

export interface ScreensPackValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
}

export function validateCommerceScreensPack(pack: unknown): ScreensPackValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!pack || typeof pack !== "object") {
    return { valid: false, errors: ["CommerceScreensPack must be a valid non-null object"], warnings: [] };
  }

  const p = pack as Partial<CommerceScreensPack>;

  if (typeof p.name !== "string" || !p.name.trim()) {
    errors.push("CommerceScreensPack 'name' is required");
  }

  if (typeof p.version !== "string" || !p.version.trim()) {
    errors.push("CommerceScreensPack 'version' is required");
  }

  if (!p.screens || typeof p.screens !== "object") {
    errors.push("CommerceScreensPack 'screens' dictionary is required");
  } else {
    const screenCount = Object.keys(p.screens).length;
    if (screenCount === 0) {
      warnings.push("CommerceScreensPack defines no screen components");
    }
    for (const [screenName, comp] of Object.entries(p.screens)) {
      if (typeof comp !== "function" && typeof comp !== "object") {
        errors.push(`Screen '${screenName}' must be a valid React component`);
      }
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
  };
}

export function registerCommerceScreensPack(pack: CommerceScreensPack): void {
  const val = validateCommerceScreensPack(pack);
  if (!val.valid) {
    throw new Error(`Invalid CommerceScreensPack '${pack?.name ?? "unknown"}': ${val.errors.join("; ")}`);
  }
  for (const [screenName, comp] of Object.entries(pack.screens)) {
    if (comp) {
      registerCommerceScreen(screenName as CommerceScreenName, comp as ComponentType<any>);
    }
  }
}

export interface CommerceScreenResolverProps<K extends CommerceScreenName> {
  name: K;
  props: CommerceScreenPropsMap[K];
  fallback: ReactNode;
}

export function CommerceScreen<K extends CommerceScreenName>({
  name,
  props,
  fallback,
}: CommerceScreenResolverProps<K>): React.JSX.Element {
  const ScreenComponent = getCommerceScreen(name);
  if (!ScreenComponent) {
    return <CommerceScreenDefault name={name}>{fallback}</CommerceScreenDefault>;
  }
  return <ScreenComponent {...(props as any)} />;
}
