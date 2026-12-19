# syntax=docker/dockerfile:1
FROM node:22-bookworm-slim AS dependencies
WORKDIR /app/backend
COPY backend/package.json backend/package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --omit=dev --no-audit --no-fund

FROM node:22-bookworm-slim AS production
WORKDIR /app/backend
ENV NODE_ENV=production PORT=4000
COPY --from=dependencies --chown=node:node /app/backend/node_modules ./node_modules
COPY --chown=node:node backend/package.json ./
COPY --chown=node:node backend/src ./src
COPY --chown=node:node ["public/logo.png", "public/offer Letter.png", "public/payslip.png", "public/client_payslip.png", "/app/public/"]
RUN chown node:node /app/backend /app/public
USER node
EXPOSE 4000
CMD ["node", "--import", "./src/config/sentry-init.js", "src/server.js"]
