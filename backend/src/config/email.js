import nodemailer from 'nodemailer';
import { env } from './env.js';

export const mailer = env.EMAIL_USER && env.EMAIL_PASSWORD
  ? nodemailer.createTransport({
      host: 'smtp.gmail.com',
      port: 587,
      secure: false,
      auth: { user: env.EMAIL_USER, pass: env.EMAIL_PASSWORD },
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 20_000,
    })
  : null;

export const emailConfigured = Boolean(mailer && env.EMAIL_USER && env.EMAIL_PASSWORD);
