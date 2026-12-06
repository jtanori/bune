import * as React from "react";
import { cn } from "@/lib/cn";

type SlotChildProps = {
  className?: string;
  children?: React.ReactNode;
} & Record<string, unknown>;

/**
 * Merge a component's own props into a single child element (`asChild`).
 *
 * Contract: docs/specs/DESIGN-SYSTEM-SPEC.md §4.2 rule 5 and §4.5 ("Polymorphism:
 * `asChild` (single child)"). This is a plain function, not a component, so it
 * adds no render layer and needs no manifest entry.
 *
 * Merge order is deliberate:
 * - `own` props first, the child's own props second (the child is the more
 *   specific declaration), except for class names, which are merged through
 *   `cn()` so Tailwind conflicts resolve instead of duplicating.
 * - Event handlers are composed: the owning component runs first and can call
 *   `preventDefault()` to stop the child's handler (this is how a loading
 *   `Button` blocks activation on an `asChild` link without unmounting it, which
 *   would drop focus).
 * - `children` prefers the slot's own children, then the child's.
 */
export function mergeSlotProps(
  child: React.ReactElement<{ className?: string } & Record<string, unknown>>,
  own: Record<string, unknown>,
): React.ReactElement<{ className?: string } & Record<string, unknown>> {
  const childProps = (child.props ?? {}) as SlotChildProps;
  const merged: SlotChildProps = { ...own, ...childProps };

  merged.className = cn(
    typeof own.className === "string" ? own.className : undefined,
    childProps.className,
  );

  for (const [key, ownValue] of Object.entries(own)) {
    if (!key.startsWith("on") || typeof ownValue !== "function") continue;
    const childValue = childProps[key];
    if (typeof childValue !== "function") continue;
    merged[key] = (...args: unknown[]) => {
      (ownValue as (...inner: unknown[]) => void)(...args);
      const event = args[0] as { defaultPrevented?: boolean } | undefined;
      if (event?.defaultPrevented) return;
      (childValue as (...inner: unknown[]) => void)(...args);
    };
  }

  merged.children = (own.children ?? childProps.children) as React.ReactNode;

  return React.cloneElement(child, merged);
}

/** True when `asChild` received something that can actually take props. */
export function isSlotChild(
  children: React.ReactNode,
): children is React.ReactElement<SlotChildProps> {
  return React.isValidElement(children);
}
