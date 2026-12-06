# Backend source map

- `config/`: validated environment and MongoDB, Redis, mail, Cloudinary, and logger setup. MongoDB stores durable CRM records; Redis handles shared rate limits, Socket.IO events, and background queues.
- `middleware/`: request context, authentication/permission guards, upload checks, and centralized errors.
- `routes/`: versioned health and permission-protected queue-monitor endpoints. CRM dashboard, lead, project, department, task, and invoice endpoints need their real Mongo models first.
- `jobs/queues/`: validated producers for email, notification, report, and cleanup jobs; queue clients are opened lazily, use separate Redis connections from API use, deduplicate supplied idempotency keys, and enforce a 10,000 waiting/delayed job cap per queue.
- `jobs/workers/` and `jobs/processors/`: independently runnable BullMQ workers, with separate Redis connections and graceful shutdown.
- `services/cache.service.js`: opt-in cache-aside helper with fixed TTL guidance, scoped cache keys, wildcard invalidation, and fail-open Redis handling.
- `routes/upload.routes.js` and `services/cloudinary.service.js`: validate uploaded image/PDF content and store profile images and private employee documents in Cloudinary.
- `services/socket-events.service.js`: whitelisted cross-process events delivered only to the authenticated user's server-assigned room.
- `controllers/`, `repositories/`, and `validators/`: add these when a real business module needs them.
- `models/`: Mongoose models and indexes. Keep model definitions small and add business collections with their API modules.

Run the API with `npm run backend:dev` and workers separately with `npm run backend:workers`. Email jobs need the Brevo API key and a verified sender. Password reset email jobs generate the one-time secret inside the worker and store only its hash in MongoDB; the app still needs a token-redemption/reset-password route and page. Retry jobs idempotently and put tenant/user/permission scope in any cache key used for private data. BullMQ job data is stored in Redis, so do not enqueue access tokens, passwords, or private documents.

## Local services

Start Redis in a separate terminal with `redis-server`; the development URL is `redis://127.0.0.1:6379`. Set `REDIS_URL` to the private connection URL from your managed Redis provider in deployment. Use a TLS (`rediss://`) URL for a hosted service that requires TLS, and keep credentials only in `backend/.env` or your deployment secret store.

- `models/quote.model.js` and `routes/quote.routes.js`: Admin-only quote CRUD, generated quote numbers, MongoDB client links, server-calculated totals, Brevo email, and browser print-to-PDF.
