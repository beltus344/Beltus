import { withSentryConfig } from '@sentry/nextjs/config';
// Proxy PostHog through /ingest to the region in NEXT_PUBLIC_POSTHOG_HOST: us.i.posthog.com or eu.i.posthog.com
const posthogApiHost = new URL(process.env.NEXT_PUBLIC_POSTHOG_HOST?.trim() || 'https://us.i.posthog.com').hostname;
const posthogAssetHost = posthogApiHost.replace('.i.posthog.com', '-assets.i.posthog.com');

/** @type {import('next').NextConfig} */
const nextConfig = {
  ...(process.env.NEXT_STANDALONE === '1' && { output: 'standalone' }),
  reactStrictMode: true,
  devIndicators: false,
  poweredByHeader: false,
  compress: true,
  images: {
    formats: ['image/avif', 'image/webp'],
  },
  async rewrites() {
    return [
      { source: '/ingest/static/:path*', destination: `https://${posthogAssetHost}/static/:path*` },
      { source: '/ingest/array/:path*', destination: `https://${posthogAssetHost}/array/:path*` },
      { source: '/ingest/:path*', destination: `https://${posthogApiHost}/:path*` },
    ];
  },
  // Required to support PostHog trailing slash API requests
  skipTrailingSlashRedirect: true,
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
        ],
      },
    ];
  },
};

const sentryAuthToken = process.env.SENTRY_AUTH_TOKEN?.trim();

export default withSentryConfig(nextConfig, {
  org: 'beltus',
  project: 'beltus-frontend',
  authToken: sentryAuthToken,
  release: { name: process.env.SENTRY_RELEASE || process.env.NEXT_PUBLIC_SENTRY_RELEASE },
  sourcemaps: {
    upload: Boolean(sentryAuthToken),
    injectDebugIds: Boolean(sentryAuthToken),
    delete: true,
  },
  telemetry: false,
  webpack: { treeshake: { removeDebugLogging: true } },
});
