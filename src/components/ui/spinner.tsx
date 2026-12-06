import * as React from "react";
import { cn } from "@/lib/cn";
import { glyphSize } from "./control-styles";

/**
 * Spinner — a loading indicator with an accessible name.
 *
 * Contract: docs/specs/DESIGN-SYSTEM-SPEC.md §4.2 (`Spinner`: size, label for
 * screen readers) and §4.6 (motion is not the only signal).
 *
 * - The SVG is `aria-hidden`; the text label is the announced content, wrapped in
 *   a `role="status"` region so it is announced politely when it appears.
 * - `label` is required: an unlabelled spinner is a purely visual cue, which is
 *   invisible to assistive tech. Pass the localized "Loading…" string.
 * - Rotation is an animation; `globals.css` collapses non-essential animation
 *   under `prefers-reduced-motion`, so the label remains the real signal.
 */
export type SpinnerSize = keyof typeof glyphSize;

export interface SpinnerProps extends React.HTMLAttributes<HTMLSpanElement> {
  size?: SpinnerSize;
  label: string;
  /** Hides the visible label but keeps it in the accessibility tree. */
  hideLabel?: boolean;
}

export function Spinner({
  className,
  size = "md",
  label,
  hideLabel = true,
  ...rest
}: SpinnerProps) {
  return (
    <span
      {...rest}
      role="status"
      data-slot="spinner"
      data-size={size}
      className={cn("inline-flex items-center gap-1 text-fg-muted", className)}
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        aria-hidden="true"
        focusable="false"
        className={cn(glyphSize[size], "animate-spin")}
      >
        <circle cx="12" cy="12" r="10" stroke="currentColor" strokeOpacity="0.25" strokeWidth="4" />
        <path
          d="M22 12a10 10 0 0 0-10-10"
          stroke="currentColor"
          strokeWidth="4"
          strokeLinecap="round"
        />
      </svg>
      <span className={cn("text-sm", hideLabel && "sr-only")}>{label}</span>
    </span>
  );
}
