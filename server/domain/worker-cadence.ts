export const ORDER_WORKER_TICK_MS = 300;
const IDLE_POLL_MS = 1500;

/**
 * The fast timer observes cheap commit revisions, not the SQLite document.
 * With an unchanged revision, periodic sweeps still run due retries, leases,
 * and scheduled notifications. A commit during an async drain is deliberately
 * compared with the revision from the drain's start on the next fast tick.
 */
export function createOrderWorkerCadence(raw?: string) {
  const idlePollMs = raw === String(IDLE_POLL_MS) ? IDLE_POLL_MS : ORDER_WORKER_TICK_MS;
  let lastStart = -Infinity;
  let startRevision: number | undefined;
  return {
    tryStart(now: number, revision: number) {
      if (idlePollMs !== ORDER_WORKER_TICK_MS &&
          revision === startRevision && now - lastStart < idlePollMs) return false;
      lastStart = now;
      startRevision = revision;
      return true;
    },
    retrySoon() {
      startRevision = undefined;
    },
  };
}
