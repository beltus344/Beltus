import * as Sentry from '@sentry/nextjs';
import { sanitizeSentryEnvelope, sentryOptions } from './backend/src/config/sentry-privacy.mjs';

if (process.env.SENTRY_FRONTEND_DSN) {
  const crmOrigin = (process.env.CRM_API_INTERNAL_URL || 'http://127.0.0.1:4000').replace(/\/+$/, '');
  const crmPattern = crmOrigin.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  Sentry.init({
    ...sentryOptions({
      dsn: process.env.SENTRY_FRONTEND_DSN,
      environment: process.env.SENTRY_ENVIRONMENT,
      nodeEnv: process.env.NODE_ENV,
      release: process.env.SENTRY_RELEASE,
      traces: process.env.SENTRY_TRACES_SAMPLE_RATE,
      component: 'next-server',
    }),
    tracePropagationTargets: [new RegExp(`^${crmPattern}/api/v1(?:/|$)`)],
  });
  Sentry.getClient()?.on('beforeEnvelope', sanitizeSentryEnvelope);
}
