# Beltus Docker deployment

See the [Sentry monitoring guide](SENTRY.md) for application monitoring and Coolify configuration.
See the [Coolify production checklist](COOLIFY.md) for the application-level variables and data migration checks.

Use Docker Engine with BuildKit and Docker Compose 2.32 or newer. The Compose project is named `beltus`. Its containers, networks, and Redis volume are scoped to that project. The frontend and API listen on host loopback ports 3100 and 4100. Redis and the worker health endpoint have no published host ports.

## Files

| File | Purpose |
| --- | --- |
| `Dockerfile` | Installs locked frontend dependencies, builds Next.js standalone output, and copies only the traced server and static assets into the non-root production image. Also provides a development target. |
| `backend/Dockerfile` | Installs production dependencies in a separate stage, then packages the Express API, BullMQ workers, and both PDF assets. The API and worker share this non-root image. Use the project root as its build context. |
| `docker-compose.yml` | Defines the frontend, backend, worker, and Redis services, health checks, startup dependencies, log rotation, networks, and Redis storage. |
| `docker-compose.dev.yml` | Adds Next.js hot reload and Node.js watch mode. Compose Watch syncs source edits into the containers. |
| `.dockerignore` and `backend/Dockerfile.dockerignore` | Keep environment files, local dependencies and Redis database dumps out of the build contexts. The backend build context uses an allowlist that includes its source and the two PDF assets. |
| `.env.docker.example` | Example public Compose settings for ports, origin, API URL, and the locations of runtime environment files. |
| `.env.docker.frontend.example` | Example server-only Brevo settings for the Next.js enquiry route. |
| `backend/.env.docker.example` | Example Atlas, JWT, Brevo, and Cloudinary runtime settings for the backend and worker. |
| `deploy/Caddyfile.example` | Example configuration for a host-based HTTPS reverse proxy. It routes CRM and Socket.IO traffic to Express. |

## Environment

Create dedicated files from the Docker examples. The existing `.env.local`, `backend/.env`, and their examples do not need changes.

```sh
cd /path/to/Beltus
umask 077
cp -n .env.docker.example .env.docker
cp -n .env.docker.frontend.example .env.docker.frontend
cp -n backend/.env.docker.example backend/.env.docker
chmod 600 .env.docker .env.docker.frontend backend/.env.docker
```

| Variable | Where and how to set it |
| --- | --- |
| `MONGODB_URI` | Required in `backend/.env.docker`. Use the existing Atlas connection URI for the intended environment. The Docker host's outbound IP must be allowed in Atlas. |
| `MONGODB_DB_NAME` | Backend runtime. Set it to the verified existing database name for production. Use a separate Atlas database name and restricted account for development and smoke tests. The app defaults to `beltuz_crm`. |
| `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` | Required in the backend file. Supply two different secrets of at least 32 characters. Preserve the existing production values through migration to keep sessions valid. For a new environment, generate each independently with `openssl rand -hex 32`. |
| `JWT_ACCESS_TTL`, `JWT_REFRESH_TTL`, `COOKIE_SAME_SITE` | Backend runtime overrides. Defaults are `15m`, `7d`, and `lax`. Production Compose enables secure cookies and expects HTTPS. |
| `BREVO_API_KEY`, `BREVO_SENDER_EMAIL` | Required for email. Set them in both runtime files with an active Brevo sender. The frontend sends contact emails and the backend handles CRM mail and newsletter confirmations. |
| `BREVO_SENDER_NAME`, `CONTACT_TO_EMAIL` | Optional in both runtime files. Defaults are `Beltuz` and `contact.beltuz@gmail.com`. |
| `CLOUDINARY_URL` | Backend runtime value for uploads. Alternatively, set all three of `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, and `CLOUDINARY_API_SECRET`. |
| `BELTUS_FRONTEND_ORIGIN` | Set in `.env.docker` to the browser origin, such as `https://beltus.in`, without a trailing slash. It controls Express and Socket.IO CORS and password-reset URLs. For local development the default is `http://localhost:3100`. |
| `NEXT_PUBLIC_CRM_API_URL` | Browser-side API base, provided as a build argument. Keep `/api/v1` for same-origin traffic. If you use a separate public HTTPS API origin, append `/api/v1` and rebuild the frontend after changing it. |
| `NEXT_PUBLIC_SITE_URL` | Optional build argument for canonical URLs and the sitemap. Defaults to `https://beltus.in`. Rebuild the frontend after changing it. |
| `CRM_API_INTERNAL_URL` | Server-only runtime origin, set by Compose to `http://backend:4000`. The Next.js proxy, newsletter route, and CMS calls add the API path themselves. |
| `REDIS_URL`, `WORKER_HEALTH_PORT`, `NODE_ENV`, `PORT`, `COOKIE_SECURE` | Compose sets these for the services. The API and worker use `redis://redis:6379`. The worker health endpoint binds to its own loopback interface on port 4001. |
| `BELTUS_FRONTEND_PORT`, `BELTUS_BACKEND_PORT` | Optional host-port overrides in `.env.docker`. Update the proxy upstreams and local browser origin if the corresponding host ports change. |
| `BELTUS_BACKEND_ENV_FILE`, `BELTUS_FRONTEND_ENV_FILE` | Optional paths to the dedicated runtime files. The API and worker still require Atlas and JWT settings from a runtime file or the hosting platform. The frontend needs Brevo settings to deliver contact emails. |
| `BOOTSTRAP_ADMIN_EMPLOYEE_ID`, `BOOTSTRAP_ADMIN_EMAIL`, `BOOTSTRAP_ADMIN_PASSWORD`, `BOOTSTRAP_ADMIN_FIRST_NAME`, `BOOTSTRAP_ADMIN_LAST_NAME` | Optional one-time backend settings for explicitly seeding a new database. Skip seeding when deploying against an existing database. |
| `BELTUS_DOMAIN` | Host Caddy environment only. Set to the production domain when using the example proxy configuration. |

Runtime files are ignored by Git and Docker. Keep them private on the host and restrict Docker daemon access because it can inspect container environments. Use `config --quiet` when validating with real credentials.

Redis uses AOF persistence in the `beltus_redis_data` named volume and the `noeviction` policy required for reliable BullMQ queues. It is reachable only from the API and worker on an internal network. Monitor free disk space and Redis memory use, and back up the volume using your normal Redis backup process. Plan to drain or migrate jobs separately if you are switching from an existing Redis service to this fresh volume.

The worker includes the existing cleanup schedule. It can delete expired sessions and old activity records according to the app's retention policy. Use an isolated Atlas database for tests, and start only one production worker deployment against a given job set during migration.

## Start, rebuild, and stop

```sh
docker compose -p beltus --env-file .env.docker config --quiet
docker compose -p beltus --env-file .env.docker build
docker compose -p beltus --env-file .env.docker up -d --wait
docker compose -p beltus --env-file .env.docker ps
```

To rebuild and recreate affected containers after a code or frontend build-argument change, use `docker compose -p beltus --env-file .env.docker up -d --build --wait`. Use `up -d --wait` for runtime environment changes. A plain restart keeps the old container environment.

To pause services, use `docker compose -p beltus --env-file .env.docker stop`. To remove the Beltus containers and networks while retaining the Redis volume, use `docker compose -p beltus --env-file .env.docker down`.

## Development

The development override points the Docker frontend on `http://localhost:3100` to the same host API on port 4000 as the host frontend on `http://localhost:3000`. Start the host API with `npm run backend:dev` using `FRONTEND_ORIGIN=http://localhost:3000`. Both frontends use that API's database and credentials. For standalone Docker development, set `BELTUS_DEV_CRM_API_INTERNAL_URL=http://backend:4000` on the Compose command to use the container API and its configured database.

To run the Docker frontend on port 3100 with the same data as the host frontend on port 3000, keep the host frontend and API running and start the frontend watcher from the project directory.

```sh
npm run docker:dev
```

This command starts only the Docker frontend. Both portals use the host API for server-backed records. When both development frontends are open at the `localhost` addresses with the same user, the portal on port 3100 also reads and updates the browser workspace on port 3000 for contacts, follow-ups, and profile settings stored on this device. Open both ports in the same browser profile.

Leave the watch command running while you edit. A save updates the host development server on port 3000 and syncs eligible frontend files to port 3100. Watch rebuilds the frontend image when dependency manifests change. Host environment files, dependencies, and Next.js build output stay outside the sync.

Use a separate Atlas database for a full development stack. For backend and worker source sync, start the override with Compose Watch from the same project directory.

```sh
docker compose -p beltus --env-file .env.docker -f docker-compose.yml -f docker-compose.dev.yml config --quiet
docker compose -p beltus --env-file .env.docker -f docker-compose.yml -f docker-compose.dev.yml up --build --watch
```

Visit `http://localhost:3100`. The local Next.js proxy handles browser requests to `/api/v1`. Local Socket.IO debugging can use `http://localhost:4100` as the Socket.IO origin with credentials, or a host reverse proxy for testing a same-origin handshake. If backend dependencies change, stop the Watch session and repeat the build command so both API and worker receive the same updated image.

## Health and logs

```sh
curl -f http://127.0.0.1:3100/
curl -fsS http://127.0.0.1:3100/api/v1/health/ready
curl -fsS http://127.0.0.1:4100/api/v1/health/ready
curl -fsS 'http://127.0.0.1:4100/socket.io/?EIO=4&transport=polling'
docker compose -p beltus --env-file .env.docker exec redis redis-cli ping
docker compose -p beltus --env-file .env.docker exec worker node -e 'fetch("http://127.0.0.1:4001/ready").then(async r => { console.log(await r.text()); process.exit(r.ok ? 0 : 1) })'
docker compose -p beltus --env-file .env.docker logs --tail=100 frontend backend worker redis
docker compose -p beltus --env-file .env.docker logs -f backend worker
```

The backend readiness endpoint reports Atlas and Redis connectivity. Worker readiness requires MongoDB, its Redis publisher, and all four running BullMQ workers. The Socket.IO polling check verifies the transport handshake. Subscribing to application events also requires an authenticated session.

## Production deployment

1. Deploy the Git revision to a Docker-capable Linux host. If migrating the live domain, verify the new stack before moving DNS or proxy traffic. Keep the existing Atlas URI, database name and signing secrets.
2. Supply the runtime credentials and set `BELTUS_FRONTEND_ORIGIN` to the live HTTPS origin. Confirm that Atlas accepts connections from this host and that production indexes have been provisioned.
3. Run the build and startup commands above. Use `ps`, readiness checks, and logs before making the site public.
4. Terminate TLS on the host reverse proxy. Use the Caddy example or equivalent routes. Send `/api/v1/website/*` to Next.js on loopback port 3100 so the consent proxy can strip unrelated cookies and block internal analytics routes. Forward `/socket.io/*` with WebSocket upgrades and other `/api/v1/*` requests directly to Express on loopback port 4100. Send website pages to Next.js. The existing Express production setting expects one trusted proxy hop.
5. Check the HTTPS homepage, `/api/v1/health/ready`, the Socket.IO handshake, and a signed-in CRM session. For subsequent releases, build and restart the Beltus project from the target Git revision while retaining the named Redis volume.
