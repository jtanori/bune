import * as React from "react";
import Link from "next/link";
import { cn } from "@/lib/cn";
import { Checkbox } from "./checkbox";
import { focusRing } from "./control-styles";

/**
 * ConsentCheckbox — explicit privacy/terms acceptance with the policy links
 * outside the toggle target.
 *
 * Contract: docs/specs/DESIGN-SYSTEM-SPEC.md §4.10 (reuse before adding) and the
 * Checkbox rule it states: *"required terms consent must compose Checkbox with
 * policy links outside the label"*. Wrapping the link inside the `<label>` would
 * make clicking "privacy notice" toggle the checkbox, which is both a broken
 * link and a false consent.
 *
 * ISS-127 requires the same shape on the contact form and the newsletter form,
 * so the pattern lives here once. Accessibility:
 * - the checkbox keeps native semantics and participates in the form;
 * - the visible sentence is associated through `id`/`htmlFor`;
 * - `error` is rendered as an assertive alert and referenced by
 *   `aria-describedby`, so a server-side refusal is announced;
 * - `required` is forwarded so assistive tech reads the requirement.
 */
export interface ConsentCheckboxProps {
  /** Form field name; both forms post `consent`. */
  name?: string;
  id: string;
  /** Consent sentence with the policy links already interpolated. */
  children: React.ReactNode;
  /** Server-side refusal message; presence marks the control invalid. */
  error?: string | null;
  required?: boolean;
  disabled?: boolean;
  testId?: string;
  className?: string;
  defaultChecked?: boolean;
}

export function ConsentCheckbox({
  name = "consent",
  id,
  children,
  error = null,
  required = true,
  disabled = false,
  testId,
  className,
  defaultChecked,
}: ConsentCheckboxProps) {
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  return (
    <div className={cn("space-y-1.5", className)}>
      <div className="flex items-start gap-inline">
        <Checkbox
          id={id}
          name={name}
          value="on"
          required={required}
          disabled={disabled}
          invalid={Boolean(error)}
          defaultChecked={defaultChecked}
          aria-labelledby={hintId}
          aria-describedby={error ? errorId : undefined}
          data-testid={testId}
          className="mt-0.5"
        />
        <span id={hintId} className="text-xs leading-relaxed text-fg-muted">
          {children}
        </span>
      </div>
      {error && (
        <p id={`${id}-error`} role="alert" className="text-xs font-semibold text-status-error">
          {error}
        </p>
      )}
    </div>
  );
}

/**
 * The standard "I agree to the privacy notice" sentence, with the link as a
 * sibling of the checkbox label text rather than inside it.
 *
 * Rendered as a fragment so the caller can place it inside a translated
 * sentence when a language needs different word order: the caller supplies
 * `before`/`after` copy and this component places the link.
 */
export function ConsentPrivacySentence({
  controlId,
  locale,
  before,
  after,
  linkLabel,
  testId = "consent-privacy-link",
}: {
  controlId: string;
  locale: string;
  /** Copy preceding the link, e.g. "I have read and accept the". */
  before: string;
  /** Copy following the link, e.g. "and the terms of service." */
  after: string;
  /** Link text, e.g. "privacy notice". */
  linkLabel: string;
  testId?: string;
}) {
  return (
    <>
      <label htmlFor={controlId}>{before}</label>{" "}
      <Link
        href={`/${locale}/privacy`}
        className={cn(
          "font-semibold text-fg-link underline underline-offset-2 hover:text-fg-link-hover",
          focusRing,
        )}
        data-testid={testId}
        target="_blank"
        rel="noreferrer"
      >
        {linkLabel}
      </Link>
      <label htmlFor={controlId}>{after.startsWith(".") ? after : ` ${after}`}</label>
    </>
  );
}
