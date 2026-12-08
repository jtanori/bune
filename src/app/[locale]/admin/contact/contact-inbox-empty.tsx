import * as React from "react";
import { AdminEmptyState } from "@/components/surfaces/admin/admin-empty-state";
import type { ContactStatus } from "@/modules/contact/service";

/**
 * ContactInboxEmpty — the empty region for `/admin/contact` (design-system
 * spec §5.6 `AdminEmptyState`, §5.4 `empty` = explanation + next action).
 *
 * Extracted from the route because the inbox has **three** different empty
 * truths and the page was over the 250-line ceiling once they were written out
 * (`tests/unit/surfaces/palette-gate.test.ts` AC-07). Keeping them here also
 * means the distinction is testable without a database.
 *
 * The distinctions exist because collapsing them is how an inbox stops being
 * trusted:
 *
 * - `first-run` — the store has never received a message. Nothing was missed;
 *   there is simply nothing yet.
 * - `inbox-zero` — every message in the whole inbox has been read or answered.
 *   This is a *success* state and says so.
 * - `filtered` — this status tab is empty while other tabs still hold mail (or
 *   an unread-only view is clear). The region must not say "inbox zero" here,
 *   or an operator stops believing the badge.
 *
 * Pure presentation: it takes the counts the route already queried and the
 * already-translated labels. It never reads the database or a session.
 */

export type ContactInboxEmptyKind = "first-run" | "inbox-zero" | "filtered";

export interface ContactInboxLabels {
  firstRunTitle: string;
  pageEmptyTitle: string;
  pageEmptyHint: string;
  inboxZeroTitle: string;
  inboxZeroHint: string;
  filteredTitle: string;
  filteredHint: string;
  /** Shown only for a filtered view, to get back to the whole inbox. */
  viewAllLabel: string;
}

export interface ContactInboxEmptyProps {
  filter: ContactStatus | "all";
  /** Per-status counts, as returned by `countContactMessages`. */
  totals: Record<ContactStatus | "total", number>;
  /** Locale-prefixed href for the unfiltered inbox. */
  allHref: string;
  /**
   * The requested page is past the last row. Distinct from every empty-inbox
   * truth: rows exist, this page just has none.
   */
  outOfRange?: boolean;
  labels: ContactInboxLabels;
}

/**
 * Decides which of the three empty truths applies.
 *
 * Exported because the classification is the part worth testing: it depends
 * only on the filter and the counts, never on rendering.
 */
export function classifyContactInboxEmpty(
  filter: ContactStatus | "all",
  totals: Record<ContactStatus | "total", number>,
): ContactInboxEmptyKind {
  if (filter === "all") return totals.total === 0 ? "first-run" : "inbox-zero";
  // A cleared `open` tab with nothing anywhere is a fresh store, not a victory;
  // a cleared `open` tab with mail in other tabs is still inbox zero for the
  // thing that matters (nothing is waiting on a person) — but the region says
  // which tab is empty so the operator is not misled about `all`.
  if (totals[filter] === 0 && totals.total === 0) return "first-run";
  if (totals[filter] === 0 && filter === "open") return "inbox-zero";
  return "filtered";
}

export function ContactInboxEmpty({
  filter,
  totals,
  allHref,
  labels,
  outOfRange = false,
}: ContactInboxEmptyProps) {
  // A page past the end is not an empty inbox. Without this branch, one open
  // message plus `?status=all&page=2` renders "All messages handled" while the
  // message is still waiting, which is exactly the claim an inbox must not lie
  // about. It offers the way back rather than a create action.
  if (outOfRange) {
    return (
      <AdminEmptyState
        data-testid="contact-page-out-of-range"
        data-inbox-state="out-of-range"
        title={labels.pageEmptyTitle}
        description={labels.pageEmptyHint}
        createLabel={labels.viewAllLabel}
        createHref={allHref}
      />
    );
  }

  const kind = classifyContactInboxEmpty(filter, totals);

  if (kind === "first-run") {
    return (
      <AdminEmptyState
        data-testid="contact-empty"
        data-inbox-state="first-run"
        title={labels.firstRunTitle}
      />
    );
  }

  if (kind === "inbox-zero") {
    return (
      <AdminEmptyState
        data-testid="contact-inbox-zero"
        data-inbox-state="inbox-zero"
        title={labels.inboxZeroTitle}
        description={labels.inboxZeroHint}
      />
    );
  }

  return (
    <AdminEmptyState
      data-testid="contact-empty"
      data-inbox-state="filtered"
      title={labels.filteredTitle}
      description={labels.filteredHint}
      createLabel={labels.viewAllLabel}
      createHref={allHref}
    />
  );
}
