import './load-env.js';
import { z } from 'zod';
import { DEFAULT_POLICY_VERSION, DEFAULT_VISITOR_POLICY_VERSION } from './website-privacy.mjs';

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  WORKER_HEALTH_PORT: z.coerce.number().int().min(0).max(65535).default(0),
  FRONTEND_ORIGIN: z.string().url().default('http://localhost:3000'),
  MONGODB_URI: z.string().min(1).refine((value) => value.startsWith('mongodb://') || value.startsWith('mongodb+srv://'), 'MONGODB_URI must be a MongoDB connection string.'),
  MONGODB_DB_NAME: z.string().min(1).default('beltuz_crm'),
  BOOTSTRAP_ADMIN_EMPLOYEE_ID: z.string().trim().min(3).max(32).optional().or(z.literal('')).default(''),
  BOOTSTRAP_ADMIN_EMAIL: z.string().trim().email().optional().or(z.literal('')).default(''),
  BOOTSTRAP_ADMIN_PASSWORD: z.string().min(8).optional().or(z.literal('')).default(''),
  BOOTSTRAP_ADMIN_FIRST_NAME: z.string().trim().min(1).max(80).optional().or(z.literal('')).default(''),
  BOOTSTRAP_ADMIN_LAST_NAME: z.string().trim().min(1).max(80).optional().or(z.literal('')).default(''),
  REDIS_URL: z.string().url().optional().or(z.literal('')).default('redis://127.0.0.1:6379'),
  ATTENDANCE_REVERSE_GEOCODER_URL: z.string().trim().url().refine((value) => {
    if (!URL.canParse(value)) return false;
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password
      && url.hostname.replace(/\.$/, '') !== 'nominatim.openstreetmap.org';
  }, 'Use a private Nominatim-compatible endpoint.').or(z.literal('')).default(''),
  JWT_ACCESS_SECRET: z.string().min(32),
  JWT_ACCESS_TTL: z.string().default('15m'),
  JWT_REFRESH_SECRET: z.string().min(32),
  EMPLOYEE_IDENTITY_SECRET: z.string().min(32).or(z.literal('')).optional(),
  JWT_REFRESH_TTL: z.string().default('7d'),
  COOKIE_SECURE: z.enum(['true', 'false']).default('false').transform((value) => value === 'true'),
  COOKIE_SAME_SITE: z.enum(['strict', 'lax', 'none']).default('lax'),
  WEBSITE_CONSENT_POLICY_VERSION: z.preprocess((value) => value || DEFAULT_POLICY_VERSION, z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,31}$/)),
  WEBSITE_AGGREGATE_STATS_ENABLED: z.enum(['true', 'false']).default('false').transform((value) => value === 'true'),
  WEBSITE_AGGREGATE_NOTICE_VERSION: z.string().default(''),
  WEBSITE_ANALYTICS_INTERNAL_KEY: z.string().min(32).or(z.literal('')).default(''),
  WEBSITE_ANALYTICS_RETENTION_DAYS: z.coerce.number().int().min(1).max(90).default(30),
  WEBSITE_CONSENT_RETENTION_DAYS: z.coerce.number().int().min(1).max(180).default(90),
  WEBSITE_VISITOR_POLICY_VERSION: z.preprocess((value) => value || DEFAULT_VISITOR_POLICY_VERSION, z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,31}$/)),
  WEBSITE_VISITOR_RETENTION_DAYS: z.coerce.number().int().min(1).max(90).default(30),
  WEBSITE_VISITOR_GEO_KEY: z.string().min(32).or(z.literal('')).default(''),
  BREVO_API_KEY: z.string().trim().default(''),
  BREVO_SENDER_EMAIL: z.string().trim().email().or(z.literal('')).default(''),
  BREVO_SENDER_NAME: z.string().trim().default('Beltuz'),
  CONTACT_TO_EMAIL: z.string().trim().email().or(z.literal('')).default(''),
  CLOUDINARY_URL: z.string().optional().default(''),
  CLOUDINARY_CLOUD_NAME: z.string().optional().default(''),
  CLOUDINARY_API_KEY: z.string().optional().default(''),
  CLOUDINARY_API_SECRET: z.string().optional().default(''),
}).superRefine((values, context) => {
  if (values.NODE_ENV === 'production' && !values.COOKIE_SECURE) {
    context.addIssue({ code: 'custom', path: ['COOKIE_SECURE'], message: 'Secure cookies must be enabled in production.' });
  }
  if (values.JWT_ACCESS_SECRET === values.JWT_REFRESH_SECRET) {
    context.addIssue({ code: 'custom', path: ['JWT_REFRESH_SECRET'], message: 'Use separate secrets for access and refresh tokens.' });
  }
  if (values.NODE_ENV === 'production' && [values.JWT_ACCESS_SECRET, values.JWT_REFRESH_SECRET].some((secret) => /replace|change_me|your_/i.test(secret))) {
    context.addIssue({ code: 'custom', path: ['JWT_ACCESS_SECRET'], message: 'Replace all example token secrets before production.' });
  }
  if (values.COOKIE_SAME_SITE === 'none' && !values.COOKIE_SECURE) {
    context.addIssue({ code: 'custom', path: ['COOKIE_SECURE'], message: 'SameSite=None cookies require Secure.' });
  }
  const cloudValues = [values.CLOUDINARY_CLOUD_NAME, values.CLOUDINARY_API_KEY, values.CLOUDINARY_API_SECRET];
  if (values.CLOUDINARY_URL && cloudValues.some(Boolean)) {
    context.addIssue({ code: 'custom', path: ['CLOUDINARY_URL'], message: 'Use CLOUDINARY_URL or the three individual Cloudinary variables, not both.' });
  } else if (!values.CLOUDINARY_URL && cloudValues.some(Boolean) && !cloudValues.every(Boolean)) {
    context.addIssue({ code: 'custom', message: 'Set all Cloudinary variables together or leave them all blank.' });
  }
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  const details = parsed.error.issues.map(({ path, message }) => `${path.join('.') || 'environment'}: ${message}`).join('\n');
  throw new Error(`Backend environment is invalid:\n${details}\nCopy backend/.env.example to backend/.env and configure it.`);
}

const configured = parsed.data;
const frontendOrigin = new URL(configured.FRONTEND_ORIGIN).origin;
export const frontendOrigins = [frontendOrigin];
const localFrontendOrigins = ['http://localhost:3000', 'http://localhost:3100', 'http://127.0.0.1:3000', 'http://127.0.0.1:3100'];
if (configured.NODE_ENV === 'development' && localFrontendOrigins.includes(frontendOrigin)) {
  frontendOrigins.push(...localFrontendOrigins.filter((origin) => origin !== frontendOrigin));
}

export const env = {
  ...configured,
  CONTACT_TO_EMAIL: configured.CONTACT_TO_EMAIL || 'contact.beltuz@gmail.com',
};
