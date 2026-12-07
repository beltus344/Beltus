# Sentry monitoring for Beltus

Use `beltus-frontend` for the browser, Next.js server and Edge runtime. Use `node-express` for Express and BullMQ. The `component` tag distinguishes runtimes. Missing DSNs leave monitoring disabled.

## Environment variables

For Compose, set these in the private Compose environment or in Coolify. For direct local runs, use `.env.local` for the frontend and `backend/.env` for the backend. Keep any existing values in those files.

| Variable | Scope and purpose |
| --- | --- |
| `NEXT_PUBLIC_SENTRY_DSN` | Frontend build or dev process. Public browser DSN for `beltus-frontend`. |
| `SENTRY_FRONTEND_DSN` | Frontend runtime. Server and Edge DSN for `beltus-frontend`, usually the same as the browser DSN. |
| `SENTRY_BACKEND_DSN` | API and worker runtime. DSN for `node-express`. |
| `SENTRY_ENVIRONMENT` | Optional runtime environment. Use `production`, `staging`, `preview`, `development` or `test`. The default is the Node environment. For direct frontend builds, also set `NEXT_PUBLIC_SENTRY_ENVIRONMENT`. Compose maps this automatically. |
| `SENTRY_TRACES_SAMPLE_RATE` | Optional runtime trace rate from 0 to 1. Defaults to 0.05 in production and 0.10 elsewhere. For the browser, use `NEXT_PUBLIC_SENTRY_TRACES_SAMPLE_RATE` at build time. Set the applicable rate to 0 for errors-only monitoring. |
| `SENTRY_PROFILE_SESSION_SAMPLE_RATE` | Optional API and worker rate. Defaults to 0. Start at 0.01 in production. Native CPU profiling runs only during sampled Node traces. |
| `SENTRY_RELEASE` | Optional Git commit SHA at build and runtime. For direct frontend builds, also set `NEXT_PUBLIC_SENTRY_RELEASE` to the same SHA. Compose maps the release into the frontend build. |
| `SENTRY_AUTH_TOKEN` | Optional frontend build secret for source-map upload. Supply it explicitly through BuildKit or an authorized CI build. The wizard's ignored `.env.sentry-build-plugin` stays local. Builds without a token skip upload. |

## Coolify

1. In **Environment Variables**, supply the three DSNs. Make `NEXT_PUBLIC_SENTRY_DSN` and any other `NEXT_PUBLIC_*` monitoring values available during the frontend build. Set `SENTRY_FRONTEND_DSN` and `SENTRY_BACKEND_DSN` as runtime values. The Compose file passes them to the appropriate services.
2. Configure separate environments for production and previews. Rebuild the frontend when public values change, and recreate the relevant containers after runtime changes.
3. For source maps, use **Docker BuildKit secrets** and mark `SENTRY_AUTH_TOKEN` build-only. Confirm that Coolify mounts the secret under the ID `SENTRY_AUTH_TOKEN` before enabling upload. If the Compose build cannot mount the secret, use an authorized CI build or leave upload disabled. Avoid build arguments for the token.
4. Keep the existing domains, proxy routes, ports and backend runtime environment file. The Compose backend image and worker command already preload Sentry. If Coolify overrides the start command, use `npm start` for the API and `npm run workers` for the worker from the backend directory, or keep the corresponding `node --import ./src/config/sentry-init.js` command from Compose. The browser and services send telemetry directly to Sentry.

For local Compose source-map upload, export `SENTRY_AUTH_TOKEN` through your secret manager and run:

```sh
docker compose -p beltus --env-file .env.docker \
  -f docker-compose.yml -f docker-compose.sentry.yml build frontend
```

If you enable upload after a frontend image has already been built, rebuild it with `--no-cache` so the upload step runs. The token is mounted during the build. Browser source maps are excluded from the public build output whether or not upload is enabled.

## Privacy and event ownership

An outgoing allowlist keeps normalized route groups, stack locations, trace timing and known operational labels. The SDK also disables request bodies, cookies, headers, query strings, user data, job payloads, database parameters, source context and stack-frame variables. The outgoing filter replaces free-form exception messages and strips logs, replay, attachments and unrecognized envelope types. Native CPU profiles use the same privacy boundary. In both Sentry projects, also enable **Prevent Storing IP Addresses**.

Express owns unexpected API 5xx errors and excludes ordinary client errors. Next.js reports its own errors and CRM transport failures. An Express response forwarded by Next.js is captured at the API, and the browser boundary skips server errors with a Next.js digest. BullMQ reports final job failures and throttles recurring infrastructure errors. Socket.IO reports server and Redis failures while ordinary invalid sessions stay out of Sentry.

## Verify

```sh
npm --prefix backend run check
npm --prefix backend test
npm run lint
npm run build
docker compose -p beltus --env-file .env.docker config --quiet
```

Use staging for intentional errors. Verify that a browser error and an uncaught Next.js handler error reach `beltus-frontend`. Verify that an Express 500 and a test job that exhausts its retries reach `node-express` once each. A normal 401 or 422 should produce no Express error event. Inspect the raw event for the expected environment and component tags and the absence of input data. The wizard's public error-generation endpoints were removed.

To send a synthetic backend event manually from `backend/` with a staging DSN:

```sh
node --import ./src/config/sentry-init.js --input-type=module -e '
  import { captureException, flush, getClient } from "@sentry/node";
  if (!getClient()) throw new Error("Set the staging SENTRY_BACKEND_DSN first");
  console.log(captureException(new Error("Beltus staging smoke test"), {
    tags: { source: "verification" }
  }));
  if (!(await flush(3000))) process.exitCode = 1;
'
```

Confirm the event ID in Sentry. To verify traces or profiles, temporarily use a higher sample rate in staging, then restore normal rates. If source-map upload is enabled, verify that a browser error resolves to the original source file and that the release is the deployed Git SHA.
