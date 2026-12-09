import { TerminalJobError } from "@/modules/jobs/types";
import { aiDeliverablesService } from "./service";

/**
 * Worker handler for the `deliverables` queue (ISS-157).
 *
 * The job id is forwarded so the service can exclude the job currently being
 * processed from the per-order budget reservation. A `skipped_budget` refusal
 * is a terminal outcome: retrying it would either hit the same budget or spend
 * money that was deliberately withheld, so the handler throws a
 * `TerminalJobError` and `failJob` marks the job failed without scheduling
 * another attempt.
 */
export async function aiDeliverableHandler(
  payload: Record<string, unknown>,
  job?: { id: string; attempts: number; maxAttempts: number },
): Promise<Record<string, unknown>> {
  try {
    const result = await aiDeliverablesService.processGenerationJob(payload, {
      jobId: job?.id,
    });
    return {
      deliverableId: result.deliverableId,
      storagePath: result.storagePath,
      skipped: result.skipped,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    // A budget refusal must fail the job instead of consuming retries: retrying
    // would either hit the same cap or spend money that was deliberately withheld.
    if (message.startsWith("skipped_budget:")) {
      throw new BudgetSkipError(message);
    }
    throw error;
  }
}

/** Terminal job error for a `skipped_budget` refusal (ISS-157). */
export class BudgetSkipError extends TerminalJobError {
  constructor(message: string) {
    super(message, "skipped_budget");
    this.name = "BudgetSkipError";
  }
}
