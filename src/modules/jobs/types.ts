export type JobStatus = "pending" | "processing" | "completed" | "failed";

export interface EnqueueJobOptions {
  maxAttempts?: number;
  delaySeconds?: number;
}

export interface JobRecord {
  id: string;
  queue: string;
  name: string;
  status: string;
  payload: Record<string, unknown>;
  result: Record<string, unknown> | null;
  attempts: number;
  maxAttempts: number;
  lastError: string | null;
  scheduledAt: Date;
  lockedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export type JobHandler = (
  payload: Record<string, unknown>,
  job: JobRecord
) => Promise<Record<string, unknown> | void>;
