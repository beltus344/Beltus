import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import morgan from 'morgan';
import { rateLimit } from 'express-rate-limit';
import { RedisStore } from 'rate-limit-redis';
import { env, frontendOrigins } from './config/env.js';
import { logger } from './config/logger.js';
import { redis } from './config/redis.js';
import { API_PREFIX } from './constants/api.js';
import { requestContext } from './middleware/request-context.js';
import { errorHandler, notFound } from './middleware/error-handler.js';
import healthRoutes from './routes/health.routes.js';
import opsRoutes from './routes/ops.routes.js';
import authRoutes from './routes/auth.routes.js';
import pageAccessRoutes from './routes/page-access.routes.js';
import employeeRoutes from './routes/employee.routes.js';
import clientRoutes from './routes/client.routes.js';
import publicEmailRoutes from './routes/public-email.routes.js';
import blogRoutes from './routes/blog.routes.js';
import packageRoutes from './routes/package.routes.js';
import quoteRoutes from './routes/quote.routes.js';
import uploadRoutes from './routes/upload.routes.js';
import payrollRoutes from './routes/payroll.routes.js';
import projectRoutes from './routes/project.routes.js';
import attendanceRoutes from './routes/attendance.routes.js';
import websitePrivacyRoutes from './routes/website-privacy.routes.js';

export const app = express();

app.disable('x-powered-by');
if (env.NODE_ENV === 'production') app.set('trust proxy', 1);
app.use(requestContext);
app.use(helmet());
app.use(cors({ origin: frontendOrigins, credentials: true, methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'] }));
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: false, limit: '1mb' }));
app.use(cookieParser());
app.use(morgan(':method :status :response-time ms', { stream: { write: (message) => logger.info(message.trim()) } }));

const publicEmailRateLimit = {
  windowMs: 15 * 60 * 1000,
  limit: 300,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  passOnStoreError: true,
};
// Redis is used for the public email endpoint's shared production rate limit.
if (redis && env.NODE_ENV === 'production') {
  publicEmailRateLimit.store = new RedisStore({
    sendCommand: (...args) => redis.call(...args),
    prefix: 'beltuz:ratelimit:public-email:',
  });
}
app.use(`${API_PREFIX}/health`, healthRoutes);
app.use(`${API_PREFIX}/ops`, opsRoutes);
app.use(`${API_PREFIX}/auth`, authRoutes);
app.use(`${API_PREFIX}/page-access`, pageAccessRoutes);
app.use(`${API_PREFIX}/employees`, employeeRoutes);
app.use(`${API_PREFIX}/clients`, clientRoutes);
app.use(`${API_PREFIX}/public/email`, rateLimit(publicEmailRateLimit), publicEmailRoutes);
app.use(`${API_PREFIX}/blogs`, blogRoutes);
app.use(`${API_PREFIX}/packages`, packageRoutes);
app.use(`${API_PREFIX}/quotes`, quoteRoutes);
app.use(`${API_PREFIX}/uploads`, uploadRoutes);
app.use(`${API_PREFIX}/payroll`, payrollRoutes);
app.use(`${API_PREFIX}/projects`, projectRoutes);
app.use(`${API_PREFIX}/website`, websitePrivacyRoutes);
app.use(`${API_PREFIX}/attendance`, attendanceRoutes);
app.use(notFound);
app.use(errorHandler);
