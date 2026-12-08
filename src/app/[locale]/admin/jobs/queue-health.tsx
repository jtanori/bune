import { AdminFormSection } from "@/components/surfaces/admin/admin-form-section";

export interface QueueSummary {
  queue: string;
  pending: number;
  processing: number;
  failed: number;
}

export function QueueHealth({
  summaries,
  labels,
}: {
  summaries: QueueSummary[];
  labels: (key: string) => string;
}) {
  return (
    <AdminFormSection title={labels("queueHealth")}>
      {summaries.length === 0 ? (
        <p className="text-xs text-fg-muted">{labels("noQueuesYet")}</p>
      ) : (
        <div
          className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4"
          data-testid="queue-summary"
        >
          {summaries.map((summary) => (
            <div
              key={summary.queue}
              data-tone={summary.failed > 0 ? "danger" : "default"}
              className="rounded-card border-control border-border-subtle bg-surface-card p-card data-[tone=danger]:border-status-error-border"
            >
              <p className="font-mono text-xs font-semibold text-fg-default">{summary.queue}</p>
              <dl className="mt-2 grid grid-cols-3 gap-2 text-center">
                <div>
                  <dt className="text-2xs font-semibold uppercase text-status-warning">
                    {labels("pending")}
                  </dt>
                  <dd className="text-lg font-semibold tabular-nums text-fg-default">
                    {summary.pending}
                  </dd>
                </div>
                <div>
                  <dt className="text-2xs font-semibold uppercase text-status-info">
                    {labels("processing")}
                  </dt>
                  <dd className="text-lg font-semibold tabular-nums text-fg-default">
                    {summary.processing}
                  </dd>
                </div>
                <div>
                  <dt className="text-2xs font-semibold uppercase text-status-error">
                    {labels("failedJobs")}
                  </dt>
                  <dd
                    className={
                      summary.failed > 0
                        ? "text-lg font-semibold tabular-nums text-status-error"
                        : "text-lg font-semibold tabular-nums text-fg-default"
                    }
                  >
                    {summary.failed}
                  </dd>
                </div>
              </dl>
            </div>
          ))}
        </div>
      )}
    </AdminFormSection>
  );
}
