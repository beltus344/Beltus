# Beltus production checklist for Coolify

Use the Git-based Docker Compose build pack with the repository root as the base directory and `docker-compose.yml` as the Compose location. Keep the frontend, backend, BullMQ worker, and Redis in the same Compose application. This preserves the internal service names and lets the backend and worker share the image built on the deployment host.

## Application environment

Confirm these keys in the Coolify application's production environment. Reuse the existing production credentials and database settings. Keep preview environments separate from the production database, Redis queues, and monitoring.

| Variable | Scope | Purpose |
| --- | --- | --- |
| `BELTUS_FRONTEND_ORIGIN` | Compose, API and worker runtime | Public HTTPS frontend origin without a trailing slash. Used for CORS, Socket.IO, and password-reset links. |
| `MONGODB_URI`, `MONGODB_DB_NAME` | API and worker runtime | Existing Atlas connection and exact production database name. |
| `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` | API and worker runtime | Existing separate JWT signing secrets. Each must be at least 32 characters. |
| `EMPLOYEE_IDENTITY_SECRET` | Backend runtime | Use a dedicated random secret of at least 32 characters before saving Aadhaar numbers. Preserve it with database backups in a separate secret store. When unset, encryption uses a key derived from `JWT_REFRESH_SECRET`. Existing records keep their original key source, so re-encrypt them before rotating that secret. |
| `BREVO_API_KEY`, `BREVO_SENDER_EMAIL` | Frontend, API and worker runtime | Brevo API key and verified sender. Required for website and CRM email delivery. |
| `CLOUDINARY_URL` **or** `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | API runtime | Existing Cloudinary account for uploads. Choose one credential format. |
| `NEXT_PUBLIC_SENTRY_DSN` | Frontend build | Browser DSN for `beltus-frontend`. |
| `SENTRY_FRONTEND_DSN` | Frontend runtime | Server and Edge DSN for `beltus-frontend`. |
| `SENTRY_BACKEND_DSN` | API and worker runtime | DSN for `node-express`. |
| `SENTRY_ENVIRONMENT` | Frontend build and all application runtimes | Set the Sentry deployment label to production. Compose maps it to the browser build variable. |

Optional settings:

- `NEXT_PUBLIC_SITE_URL` selects the canonical HTTPS origin. `NEXT_PUBLIC_CRM_API_URL` defaults to the same-origin `/api/v1` proxy. Both are frontend build settings. The public CRM URL must be browser-reachable if overridden. Compose supplies the server-only `CRM_API_INTERNAL_URL`.
- `BREVO_SENDER_NAME` and `CONTACT_TO_EMAIL` override the sender label and enquiry recipient. Preserve any existing business settings.
- `JWT_ACCESS_TTL`, `JWT_REFRESH_TTL` and `COOKIE_SAME_SITE` override the session defaults. Compose keeps secure cookies enabled for production.
- `NEXT_PUBLIC_SENTRY_TRACES_SAMPLE_RATE`, `SENTRY_TRACES_SAMPLE_RATE` and `SENTRY_PROFILE_SESSION_SAMPLE_RATE` override monitoring sampling. `SENTRY_RELEASE` can pin events to the Git commit SHA. Source-map upload uses the optional frontend build-only `SENTRY_AUTH_TOKEN` BuildKit secret. See the [Sentry guide](SENTRY.md).
- The default Redis address, backend port, worker health port and Node production mode are defined by Compose. Host port overrides are only needed for an existing host-port conflict or external reverse proxy.
- Set `WEBSITE_AGGREGATE_STATS_ENABLED=false` for this rollout. Detailed Visitor Analytics uses the existing API and database settings. `WEBSITE_VISITOR_POLICY_VERSION` and `WEBSITE_VISITOR_RETENTION_DAYS` default to `2026-12-visitor-v1` and `30`. Leave `WEBSITE_VISITOR_GEO_KEY` unset until the signed country ingress is configured and verified. [Visitor Analytics configuration](WEBSITE-PRIVACY.md)

Compose reads the optional service files configured by `BELTUS_BACKEND_ENV_FILE` and `BELTUS_FRONTEND_ENV_FILE` when they exist. In managed Coolify Compose mode, confirm the production resource variables are present in the running services. Raw Compose requires its service runtime variables to be supplied explicitly. Putting a value only in a service env file will not feed the browser build or override an explicit, empty Compose `environment` mapping. For local builds, pass the relevant files as Compose interpolation inputs. Keep credentials out of `NEXT_PUBLIC_*` variables and build arguments.

## Data and release gates

1. Verify the Coolify host can reach Atlas and its outbound IP is permitted. Confirm the current production database and collection indexes before switching traffic. Mongoose disables automatic index creation in production.
2. Preserve the existing Redis volume and verify that the rendered Redis mount still points to it at `/data`. The Compose volume is project-scoped. A different Coolify resource or project name can select a fresh volume. Back up or migrate Redis queue data before switching hosts or changing resources. Keep Redis private, retain AOF and `noeviction`, and avoid volume-removal commands.
3. Verify the API and worker use the same freshly built backend image. The worker has `pull_policy: never` and uses the Sentry preload before its BullMQ entry point. Preserve its internal readiness probe and avoid running a preview worker against production data. The worker includes the existing scheduled cleanup job.
4. Route public HTTPS to the frontend on internal port 3000. Keep the API, worker and Redis private unless an existing routing requirement needs an exception. The Next.js same-origin proxy handles CRM HTTP traffic. If browser Socket.IO clients use the public origin, route `/socket.io/*` directly to Express on internal port 4000 with WebSocket upgrades.
5. After authorized deployment, verify the frontend, API readiness (MongoDB and Redis), worker readiness, browser login, provider delivery and Sentry intake. Validate Compose with `config --quiet` when real credentials are loaded.
6. On a separate staging resource, use a disposable replica set and production-equivalent API database privileges. Confirm the detailed collections' TTL indexes, test signed country headers if enabled, test consent and revocation across tabs, and verify the secured report on current iOS Safari and Android Chrome before approving production. Keep staging domain credentials, Redis queues, and analytics storage separate from production.

The backend example uses placeholders. Credentials previously committed to Git require rotation through the provider and coordinated updates wherever they are used. Keep Redis snapshots outside source control. Removing the snapshot from current Git tracking preserves the local data file, and earlier Git revisions still contain the original snapshot.


## Client setup and quote email

Configure Brevo on both the API and the worker, and point both at the same MongoDB database and Redis service. The API saves pending client sign-in and quote emails and queues them immediately. If the worker is offline, the API can send them directly using its own Brevo credentials. The worker also checks pending records on startup and every 30 seconds. Client emails link to [the Beltus client login](https://beltus.in/login?type=client).

The API emails invoices after acceptance or when an admin chooses **Send invoice** on a sent quote. Direct billing marks the quote **Invoiced** and leaves the acceptance date empty. If delivery fails, the invoice stays in the client portal and **Email invoice** retries the same invoice. The API and worker use `public/QuotationBill.png`, `public/InvoiceBill.png` and the invoice symbol in `public/bill_logo.png`. Keep the corresponding copies in `backend/src/templates` identical for backend-only deployments. Deploy the API and worker together so portal downloads and email attachments use the same templates.

In Admin → Clients, use **Actions → Resend Client ID & password** for an active account. Confirm the registered email before sending. The client keeps their ID and receives a new password and the portal link. The password changes once the email provider accepts the message. **Retry queued sign-in email** reuses a pending request. Deploy the API and email worker together before enabling the updated portal.

In Quotes, check the email status on the existing quote and use its send action to retry a failed attempt. For Needs review or Sent, check Brevo transactional logs for the recipient before attempting further delivery.
