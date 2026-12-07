import * as Sentry from '@sentry/nextjs';
import { sanitizeSentryEnvelope, sentryOptions } from './backend/src/config/sentry-privacy.mjs';

if (process.env.SENTRY_FRONTEND_DSN) {
  Sentry.init(sentryOptions({
    dsn: process.env.SENTRY_FRONTEND_DSN,
    environment: process.env.SENTRY_ENVIRONMENT,
    nodeEnv: process.env.NODE_ENV,
    release: process.env.SENTRY_RELEASE,
    traces: process.env.SENTRY_TRACES_SAMPLE_RATE,
    component: 'next-edge',
  }));
  Sentry.getClient()?.on('beforeEnvelope', sanitizeSentryEnvelope);
}
