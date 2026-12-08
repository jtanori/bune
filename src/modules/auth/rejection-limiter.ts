export type RejectionReason = "revoked_or_rotated" | "unknown";

/** Best-effort, per-process backpressure; the database remains the global cap. */
export function createRejectionLimiter(options: { cooldownMs?: number; failureCooldownMs?: number; waitMs?: number } = {}) {
  const cooldownMs = options.cooldownMs ?? 60_000;
  const failureCooldownMs = options.failureCooldownMs ?? 5_000;
  const waitMs = options.waitMs ?? 250;
  const states: Record<RejectionReason, { pending: boolean; next: number }> = {
    revoked_or_rotated: { pending: false, next: 0 },
    unknown: { pending: false, next: 0 },
  };
  return async (reason: RejectionReason, work: () => Promise<boolean>): Promise<void> => {
    const state = states[reason];
    if (state.pending || Date.now() < state.next) return;
    state.pending = true;
    // Do not release the slot on timeout: the database operation may still be
    // queued or running. At most one operation per reason can be outstanding.
    const task = Promise.resolve().then(work).then(
      success => { state.next = Date.now() + (success ? cooldownMs : failureCooldownMs); },
      () => { state.next = Date.now() + failureCooldownMs; },
    ).finally(() => { state.pending = false; });
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([task, new Promise<void>(resolve => { timer = setTimeout(resolve, waitMs); })]);
    } finally {
      if (timer) clearTimeout(timer);
    }
  };
}
