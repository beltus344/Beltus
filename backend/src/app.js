import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import morgan from 'morgan';
import { rateLimit } from 'express-rate-limit';
import { RedisStore } from 'rate-limit-redis';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { redis } from './config/redis.js';
import { API_PREFIX } from './constants/api.js';
import { requestContext } from './middleware/request-context.js';
import { errorHandler, notFound } from './middleware/error-handler.js';
import healthRoutes from './routes/health.routes.js';
import opsRoutes from './routes/ops.routes.js';
import authRoutes from './routes/auth.routes.js';
import employeeRoutes from './routes/employee.routes.js';
import clientRoutes from './routes/client.routes.js';
import blogRoutes from './routes/blog.routes.js';
import packageRoutes from './routes/package.routes.js';
import quoteRoutes from './routes/quote.routes.js';
import uploadRoutes from './routes/upload.routes.js';

export const app = express();

app.disable('x-powered-by');
if (env.NODE_ENV === 'production') app.set('trust proxy', 1);
app.use(requestContext);
app.use(helmet());
app.use(cors({ origin: env.FRONTEND_ORIGIN, credentials: true, methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'] }));
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: false, limit: '1mb' }));
app.use(cookieParser());
app.use(morgan(':method :status :response-time ms', { stream: { write: (message) => logger.info(message.trim()) } }));

const authRateLimit = {
  windowMs: 15 * 60 * 1000,
  // Local users share one loopback IP, so allow more account switching while
  // testing Admin, Employee, and Client logins. Keep the stricter production cap.
  limit: env.NODE_ENV === 'production' ? 20 : 100,
  message: {
    ok: false,
    error: { code: 'AUTH_RATE_LIMITED', message: 'Too many login attempts. Wait 15 minutes, then try again.' },
  },
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  passOnStoreError: true,
};
if (redis) {
  authRateLimit.store = new RedisStore({
    sendCommand: (...args) => redis.call(...args),
    prefix: 'beltuz:ratelimit:auth:',
  });
}
app.use(`${API_PREFIX}/auth`, rateLimit(authRateLimit));
app.use(`${API_PREFIX}/health`, healthRoutes);
app.use(`${API_PREFIX}/ops`, opsRoutes);
app.use(`${API_PREFIX}/auth`, authRoutes);
app.use(`${API_PREFIX}/employees`, employeeRoutes);
app.use(`${API_PREFIX}/clients`, clientRoutes);
app.use(`${API_PREFIX}/blogs`, blogRoutes);
app.use(`${API_PREFIX}/packages`, packageRoutes);
app.use(`${API_PREFIX}/quotes`, quoteRoutes);
app.use(`${API_PREFIX}/uploads`, uploadRoutes);
app.use(notFound);
app.use(errorHandler);
