import * as Sentry from '@sentry/node';

const lastReport = new Map();

export function captureOperationalError(error, { source, queue, operation, throttleKey } = {}) {
  if (!Sentry.getClient()) return;
  if (throttleKey) {
    const now = Date.now();
    if (now - (lastReport.get(throttleKey) || 0) < 60_000) return;
    lastReport.set(throttleKey, now);
  }
  Sentry.captureException(error, { tags: { source, queue, operation } });
}

export function flushMonitoring() {
  return Sentry.getClient() ? Sentry.flush(2000) : Promise.resolve();
}

export function workerSpan(queue, processor) {
  return (job, token) => Sentry.startSpan({ name: queue, op: 'queue.process' }, () => processor(job, token));
}
