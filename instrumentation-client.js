import * as Sentry from '@sentry/nextjs';
import { sanitizeSentryEnvelope, sentryOptions } from './backend/src/config/sentry-privacy.mjs';

if (process.env.NEXT_PUBLIC_SENTRY_DSN) {
  Sentry.init({
    ...sentryOptions({
      dsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
      environment: process.env.NEXT_PUBLIC_SENTRY_ENVIRONMENT,
      nodeEnv: process.env.NODE_ENV,
      release: process.env.NEXT_PUBLIC_SENTRY_RELEASE,
      traces: process.env.NEXT_PUBLIC_SENTRY_TRACES_SAMPLE_RATE,
      component: 'browser',
    }),
    integrations: [Sentry.browserTracingIntegration()],
    tracePropagationTargets: [/^\/api(?:\/|$)/],
  });
  Sentry.getClient()?.on('beforeEnvelope', sanitizeSentryEnvelope);
}

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
