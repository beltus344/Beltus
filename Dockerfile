# syntax=docker/dockerfile:1
FROM node:22-bookworm-slim AS dependencies
WORKDIR /app
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --no-audit --no-fund

FROM dependencies AS source
COPY --chown=node:node app ./app
COPY --chown=node:node components ./components
COPY --chown=node:node data ./data
COPY --chown=node:node lib ./lib
COPY --chown=node:node public ./public
COPY --chown=node:node redux ./redux
COPY --chown=node:node services ./services
COPY --chown=node:node backend/src/config/brevo.mjs ./backend/src/config/brevo.mjs
COPY --chown=node:node backend/src/config/sentry-privacy.mjs ./backend/src/config/sentry-privacy.mjs
COPY --chown=node:node backend/src/config/website-privacy.mjs ./backend/src/config/website-privacy.mjs
COPY --chown=node:node backend/src/config/blog-content.mjs ./backend/src/config/blog-content.mjs
COPY --chown=node:node backend/src/config/employee-birth-date.mjs ./backend/src/config/employee-birth-date.mjs
COPY --chown=node:node backend/src/config/employee-aadhaar.mjs ./backend/src/config/employee-aadhaar.mjs
COPY --chown=node:node backend/src/config/employee-id.mjs ./backend/src/config/employee-id.mjs
COPY --chown=node:node backend/src/config/employee-email.mjs ./backend/src/config/employee-email.mjs
COPY --chown=node:node backend/src/config/package-categories.mjs ./backend/src/config/package-categories.mjs
COPY --chown=node:node backend/src/config/payslip-calculation.mjs ./backend/src/config/payslip-calculation.mjs
COPY --chown=node:node backend/src/config/quote-limits.mjs ./backend/src/config/quote-limits.mjs
COPY --chown=node:node backend/src/config/quote-content.mjs ./backend/src/config/quote-content.mjs
COPY --chown=node:node proxy.js ./proxy.js
COPY --chown=node:node AGENTS.md jsconfig.json next.config.mjs postcss.config.js tailwind.config.js instrumentation*.js sentry.*.config.js ./
RUN chown node:node /app /app/backend /app/backend/src /app/backend/src/config

FROM source AS development
ENV NODE_ENV=development NEXT_TELEMETRY_DISABLED=1
USER node
EXPOSE 3000
CMD ["node", "node_modules/next/dist/bin/next", "dev", "--webpack", "--hostname", "0.0.0.0"]

FROM source AS build
ARG NEXT_PUBLIC_CRM_API_URL=/api/v1
ARG NEXT_PUBLIC_SITE_URL=https://beltus.in
ARG NEXT_PUBLIC_SENTRY_DSN
ARG NEXT_PUBLIC_SENTRY_ENVIRONMENT
ARG NEXT_PUBLIC_SENTRY_TRACES_SAMPLE_RATE
ARG NEXT_PUBLIC_SENTRY_RELEASE
ENV NEXT_PUBLIC_CRM_API_URL=${NEXT_PUBLIC_CRM_API_URL} \
    NEXT_PUBLIC_SITE_URL=${NEXT_PUBLIC_SITE_URL} \
    NEXT_PUBLIC_SENTRY_DSN=${NEXT_PUBLIC_SENTRY_DSN} \
    NEXT_PUBLIC_SENTRY_ENVIRONMENT=${NEXT_PUBLIC_SENTRY_ENVIRONMENT} \
    NEXT_PUBLIC_SENTRY_TRACES_SAMPLE_RATE=${NEXT_PUBLIC_SENTRY_TRACES_SAMPLE_RATE} \
    NEXT_PUBLIC_SENTRY_RELEASE=${NEXT_PUBLIC_SENTRY_RELEASE} \
    NEXT_STANDALONE=1 \
    NEXT_TELEMETRY_DISABLED=1
USER node
RUN --mount=type=secret,id=SENTRY_AUTH_TOKEN,env=SENTRY_AUTH_TOKEN npm run build

FROM node:22-bookworm-slim AS production
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3000
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
COPY --from=build --chown=node:node /app/public ./public
USER node
EXPOSE 3000
CMD ["node", "server.js"]
