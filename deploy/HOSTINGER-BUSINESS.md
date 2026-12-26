# Move Beltus from Coolify to Hostinger Business without a VPS

The Next.js website and Express API each use one [Hostinger Web App](https://www.hostinger.com/support/how-to-deploy-monorepos-with-npm-yarn-or-pnpm-on-hostinger/). This guide keeps MongoDB on Atlas. It uses Render as one paid option for the current Redis queue and worker. Check [Render pricing](https://render.com/pricing) before provisioning either service.

**If you want to use only your existing hosting budget**, read the last section first. [Hostinger Business limits](https://www.hostinger.com/support/hostinger-node-js-limits-for-web-and-cloud-plans/) exclude a local Redis server, permanent queue workers and inbound WebSockets. The current browser app uses HTTP for CRM requests. If other clients rely on WebSocket connections to Socket.IO, they will need a separate solution before you switch.

## 1. Preserve the live data

- Keep Coolify serving the live domain during setup. Save the current DNS records, production settings and a restorable database backup. Keep credentials out of Git. The local development files may point to a different database.
- Check the production MongoDB host in Coolify. If it is Atlas, reuse the existing cluster and exact database name. If it runs inside Coolify, migrate the data and indexes to Atlas first. Plan a final sync while writes are paused. Do not seed the existing database.
- Check where Redis runs. A Compose address such as `redis://redis:6379` only works inside that Docker network. Save a Redis backup and account for pending jobs before retiring it. If you already use an independent persistent Redis service that supports BullMQ, you can keep it.
- The examples use `beltus.in` for the site and a new `api.beltus.in` subdomain for the API. The repository also hardcodes some sign-in links to `beltus.in`. Check those links before using a different production domain.

## 2. Prepare the queue

If replacing Coolify Redis, create [Render Key Value](https://render.com/docs/key-value) with persistence enabled (Journal + Snapshot) and the `noeviction` policy. Choose the same region for the worker. In the Key Value networking settings allow the Hostinger API server's outbound IP or ranges. Confirm those addresses with Hostinger. Your personal IP and the website's DNS address may differ from the server's outbound IP.

Use **Connect** to find the external TLS URL for Hostinger and the internal URL for a Render worker in the same workspace and region. Both must refer to this one instance. Creating it does not transfer existing jobs.

For databases with a [staged private file migration](../README.md#private-file-rollout), use an isolated database for preview. At the production switch, upgrade the worker first and then start the new API with the same Cloudinary environment. Keep both services on this version or newer after the database copies have been removed.

## 3. Deploy the Express API first

In [Hostinger](https://www.hostinger.com/support/how-to-deploy-a-nodejs-website-in-hostinger/), open **Websites → Add website → Web app**. Choose a Node.js app, import the Beltus Git repository, and select the production revision. Use an unused API subdomain or a temporary domain. Keep live DNS in place during the preview.

| Setting | API | Website (step 4) |
| --- | --- | --- |
| Framework preset | Express | Next.js |
| Root directory | `backend` | `./` |
| Runtime and package manager | Node.js 22.x (22.18 or newer), npm | Node.js 22.x (22.13 or newer), npm |
| Build command | None | `npm run build` |
| Output directory | Leave empty | `.next` |
| Entry file | `src/server.js` | Let the Next.js preset handle it |

If your Node 22 release is too old, use Hostinger's Node 24.x option. Leave the listening port to Hostinger. The API reads `PORT` automatically. The plain entry file skips the optional Sentry preload used by `npm start`.

Under **Environment variables → Edit**, fill the following API settings. Replace every angle-bracket value privately before saving. Use the preview website's actual HTTPS origin during preview. The production example follows.

```dotenv
NODE_ENV=production
FRONTEND_ORIGIN=https://beltus.in
MONGODB_URI=<production Atlas connection string>
MONGODB_DB_NAME=<exact production database name>
JWT_ACCESS_SECRET=<existing production access secret>
JWT_REFRESH_SECRET=<existing production refresh secret>
COOKIE_SECURE=true
COOKIE_SAME_SITE=lax
REDIS_URL=<external rediss URL for the queue>
BREVO_API_KEY=<production Brevo API key>
BREVO_SENDER_EMAIL=<verified Brevo sender address>
BREVO_SENDER_NAME=Beltuz
CLOUDINARY_URL=<existing Cloudinary URL>
WEBSITE_AGGREGATE_STATS_ENABLED=false
```

- Map Coolify's `BELTUS_FRONTEND_ORIGIN` to `FRONTEND_ORIGIN`. Keep your production token lifetimes and cookie settings if customized. The two JWT secrets must be distinct and each at least 32 characters.
- If you use `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY` and `CLOUDINARY_API_SECRET`, use those three together and omit `CLOUDINARY_URL`. Keep any existing attendance geocoder and other integration settings you rely on.
- Add the API's outbound addresses to the [Atlas IP access list](https://www.mongodb.com/docs/atlas/security/ip-access-list/). Use a separate database and queue for preview jobs. If you use production data for the final connection check, keep it read-only during the check.
- Deploy. Open `https://api.beltus.in/api/v1/health/ready` using the actual API hostname. Check `data.database` and `data.redis` for `ok`. This endpoint can return HTTP 200 even if Redis is unavailable. It does not check the worker.

## 4. Deploy the Next.js website

Create a second Web App from the same repository and revision, using the website column above. A temporary site address lets you preview the site while Coolify serves the live domain. Use the actual preview URLs first.

```dotenv
NEXT_PUBLIC_SITE_URL=https://beltus.in
NEXT_PUBLIC_CRM_API_URL=/api/v1
CRM_API_INTERNAL_URL=https://api.beltus.in
BREVO_API_KEY=<production Brevo API key>
BREVO_SENDER_EMAIL=<verified Brevo sender address>
BREVO_SENDER_NAME=Beltuz
CONTACT_TO_EMAIL=contact.beltuz@gmail.com
WEBSITE_AGGREGATE_STATS_ENABLED=false
```

The Next.js proxy adds `/api/v1` to the API origin. Point `CRM_API_INTERNAL_URL` at Express. Pointing it at the website itself can cause a request loop. `CONTACT_TO_EMAIL` is optional on both apps if the default address above is correct. Keep MongoDB, Redis and JWT credentials off the website app.

Open `/api/v1/health/ready` on the website domain too. Confirm the same database and Redis status. Check login and existing records. For preview email and upload checks use controlled recipients and isolated data.

## 5. Switch the worker and domain

1. Prepare a [Render Background Worker](https://render.com/docs/background-workers) from the same repository and revision. Use Node.js 22.18 or newer, root `backend`, build command `npm ci`, and start command `npm run workers`. Use the API settings from step 3 with the internal URL for the same Key Value instance. Add the [worker's outbound IP ranges](https://render.com/docs/outbound-ip-addresses) to Atlas. Wait until the handoff before starting this worker against production. It immediately checks pending deliveries and schedules data cleanup.
2. Pause production writes and let the Coolify worker finish active jobs. With a user who has `jobs.monitor`, inspect `/api/v1/ops/queues` on the existing site. Account for waiting, delayed and failed jobs, including pending emails. Preserve or migrate any outstanding work before switching Redis. The recurring cleanup schedule is recreated automatically.
3. Stop the old worker. Complete any final database sync. Start the new worker and look for `BullMQ workers started` in its logs. Check one controlled queued delivery and its provider status. A successful contact form uses Brevo directly and does not prove the worker is running.
4. Set the final `FRONTEND_ORIGIN` on the API and worker. Set the final site and API URLs in the website settings and [redeploy the website](https://www.hostinger.com/support/how-to-edit-or-add-environment-variables-after-deployment/). [Connect the domain](https://www.hostinger.com/support/how-to-connect-a-custom-domain-to-a-node-js-application/) and use the DNS values Hostinger shows. Preserve unrelated mail records. Keep the old app from accepting writes while DNS changes propagate.
5. Check HTTPS, readiness on both hosts, CRM sign-in, an existing quote and PDF, uploads, contact delivery and queued delivery. Resume normal traffic. Keep a rollback copy until the new site is stable. If rolling back, pause writes, reconcile any new data and jobs, and stop the new worker before restarting the previous one.
6. Once traffic has moved and the data and pending jobs are accounted for, remove only the retired Beltus resources in Coolify. Keep the live Atlas cluster and any shared services.

## If you want to avoid another hosting bill

The two Web Apps can be previewed without a worker. If testing without Redis, the API needs an explicitly empty `REDIS_URL`. Omitting it makes the current code try local Redis. Only use this preview option if the dashboard preserves empty values. In this mode the API uses local rate limits and the readiness endpoint reports `redis: "not-configured"`.

To retire the worker without another provider, the application needs changes. One approach is to keep pending delivery records in Atlas, process limited batches with duplicate protection, and run cleanup separately using [Hostinger scheduled Node.js scripts](https://www.hostinger.com/support/how-to-run-cron-jobs-for-node-js-websites-at-hostinger/). Each script must finish and exit. The existing `npm run workers` command stays running and cannot be used as that cron job. Review the other queue producers and shared rate limits before switching production.
