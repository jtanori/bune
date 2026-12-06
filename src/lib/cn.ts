import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

/**
 * Class name merge for every component.
 *
 * Contract: docs/specs/DESIGN-SYSTEM-SPEC.md §4.5 ("Class merge"). `clsx`
 * resolves conditional values; `tailwind-merge` makes the last conflicting
 * utility win, so a caller's `className` always overrides a variant.
 *
 * The merge is extended with the semantic token utilities this repository
 * defines in `tailwind.config.ts`. Stock `tailwind-merge` only knows Tailwind's
 * default scales, so without these groups `shadow-xs shadow-overlay`,
 * `max-w-page max-w-prose`, or `h-control-md h-full` would be emitted together
 * and the winner would depend on CSS source order instead of the caller. Every
 * group below mirrors a family mapped in `tailwind.config.ts` (§3.4); a token
 * family added there must be added here too, and
 * `tests/unit/components/cn.test.ts` asserts that for the value families.
 */
const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      spacing: [
        "gutter",
        "page-x",
        "page-y",
        "section",
        "stack",
        "inline",
        "card",
        "field",
        "control",
        "control-x",
        "control-padding",
        "card-padding",
        "table-x",
        "table-y",
      ],
      colors: [
        "surface",
        "fg",
        "brand",
        "action",
        "status",
        "border",
        "focus",
        "overlay",
        "skeleton",
        "chart",
        "selection",
      ],
      borderRadius: ["control", "card", "overlay", "pill", "skeleton"],
      borderWidth: ["control"],
    },
    classGroups: {
      h: [
        {
          h: [
            "header",
            "control-sm",
            "control-md",
            "control-lg",
            "table-row",
            "badge",
            "icon-sm",
            "icon-md",
            "icon-lg",
            "avatar-sm",
            "avatar-md",
            "avatar-lg",
          ],
        },
      ],
      w: [{ w: ["icon-sm", "icon-md", "icon-lg", "avatar-sm", "avatar-md", "avatar-lg"] }],
      shadow: [{ shadow: ["xs", "sm", "md", "lg", "xl", "overlay", "focus"] }],
      "max-w": [
        {
          "max-w": [
            "narrow",
            "default",
            "wide",
            "page",
            "content",
            "prose",
            "dialog-sm",
            "dialog-md",
            "dialog-lg",
          ],
        },
      ],
      z: [{ z: ["sticky", "overlay", "modal", "toast"] }],
      duration: [{ duration: ["instant", "fast", "base", "slow"] }],
      ease: [{ ease: ["standard", "emphasized", "exit"] }],
    },
  },
});

/**
 * Merges conditional class values into one deterministic class string.
 *
 * - Never concatenate conditional class strings by hand; pass them to `cn`.
 * - Never build a class name from untrusted input; every variant is a closed
 *   union, so this stays a compile-time concern.
 */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}
