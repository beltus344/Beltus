import { BatchLogRecordProcessor, LoggerProvider } from '@opentelemetry/sdk-logs';
import { OTLPLogExporter } from '@opentelemetry/exporter-logs-otlp-http';
import { SeverityNumber } from '@opentelemetry/api-logs';
import { resourceFromAttributes } from '@opentelemetry/resources';

// Dedicated PostHog logger. Only lines emitted through `postHogLog` are exported;
// the app's existing console / Sentry logging is untouched.
// The logger comes from the LoggerProvider built here, not the global `logs` API.

let provider;
let logger;
let warned = false;

function init() {
  if (logger !== undefined) return logger;

  const token = process.env.NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN;
  const host = process.env.NEXT_PUBLIC_POSTHOG_HOST;

  if (!token || !host) {
    if (process.env.NODE_ENV !== 'production' && !warned) {
      warned = true;
      const missing = !token ? 'NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN' : 'NEXT_PUBLIC_POSTHOG_HOST';
      console.warn(
        `${missing} variable required by PostHog is missing or un-configured, this causes events to be silently missed. This error stops appearing once ${missing} is configured`
      );
    }
    logger = null;
    return logger;
  }

  try {
    provider = new LoggerProvider({
      resource: resourceFromAttributes({ 'service.name': 'beltus-web' }),
      processors: [
        new BatchLogRecordProcessor(
          new OTLPLogExporter({
            url: `${host.replace(/\/$/, '')}/i/v1/logs`,
            headers: {
              Authorization: `Bearer ${token}`,
              'Content-Type': 'application/json',
            },
          })
        ),
      ],
    });
    logger = provider.getLogger('beltus-web');
  } catch {
    logger = null;
  }
  return logger;
}

/**
 * Emit a structured log line to PostHog Logs. Fire-and-forget: never throws and
 * never waits on delivery. Do not pass secrets, request bodies or user data.
 */
export function postHogLog(severity, body, attributes = {}) {
  try {
    const l = init();
    if (!l) return;
    l.emit({
      body,
      severityNumber: SeverityNumber[severity] ?? SeverityNumber.INFO,
      severityText: severity,
      attributes,
    });
  } catch {
    // Logging must never affect the request.
  }
}

/** Flush buffered lines. Used at shutdown only, with a bounded wait. */
export async function shutdownPostHogLogs(timeoutMs = 3000) {
  if (!provider) return;
  try {
    await Promise.race([
      provider.shutdown(),
      new Promise((resolve) => setTimeout(resolve, timeoutMs)),
    ]);
  } catch {
    // Ignore delivery errors at shutdown.
  }
}
