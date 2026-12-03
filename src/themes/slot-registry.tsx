import React from "react";
import type { StorefrontSlotName } from "./types";

type AnySlotComponent = React.ComponentType<any>;

const slotOverrideRegistry = new Map<StorefrontSlotName, AnySlotComponent>();

/**
 * Register a custom React component to override a default storefront page slot.
 */
export function registerSlotOverride<P = Record<string, unknown>>(
  slotName: StorefrontSlotName,
  component: React.ComponentType<P>
): void {
  slotOverrideRegistry.set(slotName, component as AnySlotComponent);
}

/**
 * Clear a single slot override or reset the entire registry.
 */
export function clearSlotOverrides(slotName?: StorefrontSlotName): void {
  if (slotName) {
    slotOverrideRegistry.delete(slotName);
  } else {
    slotOverrideRegistry.clear();
  }
}

/**
 * Resolve the active component for a named slot (returns custom override if registered, otherwise default fallback).
 */
export function getSlotComponent<P = Record<string, unknown>>(
  slotName: StorefrontSlotName | string,
  defaultComponent?: React.ComponentType<P>
): React.ComponentType<P> {
  const override = slotOverrideRegistry.get(slotName as StorefrontSlotName);
  return ((override as React.ComponentType<P> | undefined) ?? defaultComponent) as React.ComponentType<P>;
}

/**
 * Declarative wrapper for rendering a storefront slot with automatic override resolution.
 */
export function StoreSlot<P extends object>({
  name,
  fallback,
  slotProps,
}: {
  name: StorefrontSlotName;
  fallback: React.ComponentType<P>;
  slotProps: P;
}) {
  const ResolvedComponent = getSlotComponent(name, fallback);
  return React.createElement(ResolvedComponent as React.ComponentType<P>, slotProps);
}
