import './load-env.js';
import * as Sentry from '@sentry/node';
import { sanitizeSentryEnvelope, sentryOptions, sentryRate } from './sentry-privacy.mjs';

const dsn = process.env.SENTRY_BACKEND_DSN;
if (dsn) {
  const component = process.argv[1]?.endsWith('/jobs/workers/index.js') ? 'worker' : 'backend';
  const options = sentryOptions({
    dsn,
    environment: process.env.SENTRY_ENVIRONMENT,
    nodeEnv: process.env.NODE_ENV,
    release: process.env.SENTRY_RELEASE,
    traces: process.env.SENTRY_TRACES_SAMPLE_RATE,
    component,
  });

  const profileRate = options.tracesSampleRate ? sentryRate(process.env.SENTRY_PROFILE_SESSION_SAMPLE_RATE, 0) : 0;
  let profiler;
  if (profileRate) {
    try {
      const { nodeProfilingIntegration } = await import('@sentry/profiling-node');
      profiler = nodeProfilingIntegration();
    } catch {
      console.warn('[sentry] Native profiling is unavailable for this Node runtime.');
    }
  }

  const disabled = new Set(['Express', 'LocalVariables', 'ContextLines', 'Console', 'NodeContext', 'Modules', 'ProcessSession', 'OnUnhandledRejection']);
  const client = Sentry.init({
    ...options,
    integrations: (defaults) => [
      ...defaults.filter(({ name }) => !disabled.has(name)),
      Sentry.onUnhandledRejectionIntegration({ mode: 'strict' }),
      ...(component === 'backend' ? [Sentry.expressIntegration({ shouldHandleError: false })] : []),
      ...(profiler ? [profiler] : []),
    ],
    ...(profiler && { profileSessionSampleRate: profileRate, profileLifecycle: 'trace' }),
  });
  client?.on('beforeEnvelope', sanitizeSentryEnvelope);
}
