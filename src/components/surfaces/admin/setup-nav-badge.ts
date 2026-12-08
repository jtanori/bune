import type { AdminNavigationBadge } from "./admin-surface-contract";

/**
 * Maps a setup-state read to the nav badge, including its failure.
 *
 * The three outcomes are deliberately distinct. `readSetupState` degrades
 * internally for most failures, but it can still reject (a damaged schema, a
 * connection lost before the first caught query). Folding that into "complete"
 * would tell the owner everything is finished at the exact moment the check
 * could not run — the one answer that is worse than "unknown".
 *
 * Pure and framework-free on purpose: it takes the outcome and the already
 * translated labels, so the layout decides *what happened* and this decides
 * *how to say it*. Nothing here reads the database or a session.
 */
export type SetupReadOutcome =
  { readonly ok: true; readonly complete: boolean } | { readonly ok: false };

export interface SetupBadgeLabels {
  /** Setup is unfinished. */
  incomplete: string;
  /** Setup is finished. */
  complete: string;
  /** The read failed; the state is genuinely unknown. */
  unknown: string;
}

export function setupNavigationBadge(
  outcome: SetupReadOutcome,
  labels: SetupBadgeLabels,
): AdminNavigationBadge {
  if (!outcome.ok) return { state: "unknown", label: labels.unknown };
  return outcome.complete
    ? { state: "complete", label: labels.complete }
    : { state: "incomplete", label: labels.incomplete };
}
