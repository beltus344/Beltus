import { withSentryConfig } from '@sentry/nextjs/config';
/** @type {import('next').NextConfig} */
const nextConfig = {
  ...(process.env.NEXT_STANDALONE === '1' && { output: 'standalone' }),
  reactStrictMode: true,
  devIndicators: false,
  poweredByHeader: false,
  compress: true,
  outputFileTracingIncludes: {
    '/api/attendance-vision/*': ['./node_modules/@mediapipe/tasks-vision/wasm/*'],
  },
  images: {
    formats: ['image/avif', 'image/webp'],
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        ],
      },
      {
        source: process.env.NODE_ENV === 'development' ? '/:path((?!dev-workspace-storage$).*)' : '/:path*',
        headers: [{ key: 'X-Frame-Options', value: 'SAMEORIGIN' }],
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
