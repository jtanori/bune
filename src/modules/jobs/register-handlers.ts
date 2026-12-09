import { aiDeliverableHandler } from "@/modules/ai-deliverables/handler";
import { accountDeletionHandler } from "@/modules/privacy/deletion";
import { retentionHandler } from "@/modules/privacy/retention";
import { defaultWorker } from "./worker";

/**
 * Registers the handlers for every feature-owned queue.
 *
 * Kept out of `worker.ts` so the generic job worker never imports an optional
 * module (ADR-025). The runtime entrypoints (`/api/jobs/process` and the admin
 * drain action) import this module for its registration side effect.
 */
export function registerDefaultHandlers(): void {
  defaultWorker.registerHandler("deliverables", aiDeliverableHandler);
  defaultWorker.registerHandler("privacy", accountDeletionHandler);
  defaultWorker.registerHandler("maintenance", retentionHandler);
}

registerDefaultHandlers();
