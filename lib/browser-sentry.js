import * as Sentry from '@sentry/nextjs';
import { sanitizeSentryEnvelope, sentryOptions } from '../backend/src/config/sentry-privacy.mjs';

export function startBrowserMonitoring(isAllowed) {
  const options = sentryOptions({
    dsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
    environment: process.env.NEXT_PUBLIC_SENTRY_ENVIRONMENT,
    nodeEnv: process.env.NODE_ENV,
    release: process.env.NEXT_PUBLIC_SENTRY_RELEASE,
    traces: process.env.NEXT_PUBLIC_SENTRY_TRACES_SAMPLE_RATE,
    component: 'browser',
  });
  const { tracesSampleRate, ...sentryConfig } = options;
  Sentry.init({
    ...sentryConfig,
    tracesSampler: () => isAllowed() ? tracesSampleRate : 0,
    integrations: (defaults) => [...defaults.filter((item) => item.name !== 'BrowserSession'), Sentry.browserTracingIntegration()],
    beforeSend: (event) => isAllowed() ? event : null,
    beforeSendTransaction: (event) => isAllowed() ? event : null,
    transport: (options) => {
      const transport = Sentry.makeFetchTransport(options);
      return {
        ...transport,
        send: (envelope) => isAllowed() ? transport.send(envelope) : Promise.resolve({ statusCode: 204 }),
      };
    },
  });
  Sentry.getClient()?.on('beforeEnvelope', sanitizeSentryEnvelope);
}

export function updateBrowserMonitoring(enabled) {
  const client = Sentry.getClient();
  if (client) client.getOptions().enabled = enabled;
}

export const trackTransition = Sentry.captureRouterTransitionStart;
