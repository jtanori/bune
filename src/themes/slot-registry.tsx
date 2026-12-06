import React from "react";
import type { SlotPropsMap } from "./slot-contracts";
import type { StorefrontSlotName } from "./types";

type AnySlotComponent = React.ComponentType<any>;

const slotOverrideRegistry = new Map<StorefrontSlotName, AnySlotComponent>();

/** Register one override using the props contract for its slot name. */
export function registerSlotOverride<K extends StorefrontSlotName>(
  slotName: K,
  component: React.ComponentType<SlotPropsMap[K]>,
): void {
  // Map.set intentionally keeps last-registration-wins behavior.
  slotOverrideRegistry.set(slotName, component as AnySlotComponent);
}

/** Clear a single slot override or reset the entire registry. */
export function clearSlotOverrides(slotName?: StorefrontSlotName): void {
  if (slotName) {
    slotOverrideRegistry.delete(slotName);
  } else {
    slotOverrideRegistry.clear();
  }
}

/** Resolve a typed override, optionally returning the caller's typed fallback. */
export function getSlotComponent<K extends StorefrontSlotName>(
  slotName: K,
  defaultComponent?: React.ComponentType<SlotPropsMap[K]>,
): React.ComponentType<SlotPropsMap[K]> | undefined {
  const override = slotOverrideRegistry.get(slotName);
  return (override as React.ComponentType<SlotPropsMap[K]> | undefined) ?? defaultComponent;
}

/** Declarative, name-to-props typed wrapper for a storefront slot. */
export function StoreSlot<K extends StorefrontSlotName>({
  name,
  fallback,
  slotProps,
}: {
  name: K;
  fallback: React.ComponentType<SlotPropsMap[K]>;
  slotProps: SlotPropsMap[K];
}) {
  const ResolvedComponent = getSlotComponent(name, fallback);
  return React.createElement(ResolvedComponent as React.ComponentType<SlotPropsMap[K]>, slotProps);
}
