import { env } from './env.js';
import { createBrevoMailer } from './brevo.mjs';

export const mailer = createBrevoMailer(env);
