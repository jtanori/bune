import { jobService } from "./service";
import { JobRecord } from "./types";
import { aiDeliverablesService } from "@/modules/ai-deliverables/service";

export type JobHandler = (payload: Record<string, unknown>) => Promise<void>;

export interface DrainResult {
  queue: string;
  processedCount: number;
  completedIds: string[];
  failedIds: string[];
}

export class JobWorker {
  private handlers = new Map<string, JobHandler>();

  registerHandler(queue: string, handler: JobHandler): void {
    this.handlers.set(queue, handler);
  }

  getRegisteredQueues(): string[] {
    return Array.from(this.handlers.keys());
  }

  async processNext(queue: string): Promise<JobRecord | null> {
    const job = await jobService.acquireNextJob(queue);
    if (!job) return null;

    const handler = this.handlers.get(queue);
    if (!handler) {
      await jobService.failJob(job.id, `No handler registered for queue: ${queue}`);
      return job;
    }

    try {
      await handler(job.payload);
      await jobService.completeJob(job.id);
      return job;
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : String(err);
      await jobService.failJob(job.id, errorMsg);
      return job;
    }
  }

  /**
   * Drains up to `maxJobs` ready jobs from a specific queue.
   */
  async drainQueue(queue: string, maxJobs = 10): Promise<DrainResult> {
    const completedIds: string[] = [];
    const failedIds: string[] = [];
    let processedCount = 0;

    for (let i = 0; i < maxJobs; i++) {
      const job = await jobService.acquireNextJob(queue);
      if (!job) break;

      processedCount++;
      const handler = this.handlers.get(queue);
      if (!handler) {
        await jobService.failJob(job.id, `No handler registered for queue: ${queue}`);
        failedIds.push(job.id);
        continue;
      }

      try {
        await handler(job.payload);
        await jobService.completeJob(job.id);
        completedIds.push(job.id);
      } catch (err) {
        const errorMsg = err instanceof Error ? err.message : String(err);
        await jobService.failJob(job.id, errorMsg);
        failedIds.push(job.id);
      }
    }

    return {
      queue,
      processedCount,
      completedIds,
      failedIds,
    };
  }

  /**
   * Drains all registered queues up to `maxJobsPerQueue`.
   */
  async drainAllQueues(maxJobsPerQueue = 10): Promise<DrainResult[]> {
    const results: DrainResult[] = [];
    for (const queue of this.getRegisteredQueues()) {
      const res = await this.drainQueue(queue, maxJobsPerQueue);
      results.push(res);
    }
    return results;
  }
}

export const defaultWorker = new JobWorker();
defaultWorker.registerHandler("deliverables", async (payload: Record<string, unknown>) => {
  await aiDeliverablesService.processGenerationJob(payload);
});
