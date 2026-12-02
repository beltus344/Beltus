import { Router } from 'express';
import { z } from 'zod';
import { emailConfigured, mailer } from '../config/email.js';
import { env } from '../config/env.js';
import { NewsletterSubscriber } from '../models/newsletter-subscriber.model.js';
import { HttpError } from '../utils/http-error.js';

const router = Router();
const contactSchema = z.object({
  firstName: z.string().trim().min(1).max(80),
  lastName: z.string().trim().max(80).optional().default(''),
  email: z.string().trim().email().max(254),
  phone: z.string().trim().max(40),
  company: z.string().trim().max(160).optional().default(''),
  service: z.string().trim().min(1).max(120),
  budget: z.string().trim().max(80).optional().default(''),
  message: z.string().trim().min(1).max(2000),
});
const newsletterSchema = z.object({ email: z.string().trim().email().max(254) });

function requireEmailConfiguration() {
  if (!emailConfigured || !mailer) {
    throw new HttpError(503, 'EMAIL_NOT_CONFIGURED', 'Email delivery is not configured on this server.');
  }
}

router.post('/contact', async (request, response, next) => {
  try {
    const data = contactSchema.parse(request.body);
    requireEmailConfiguration();
    const fullName = `${data.firstName} ${data.lastName}`.trim();
    const text = [
      `Name: ${fullName}`,
      `Email: ${data.email}`,
      `Phone: ${data.phone}`,
      `Company: ${data.company || 'Not provided'}`,
      `Service: ${data.service}`,
      `Budget: ${data.budget || 'Not provided'}`,
      '',
      'Message:',
      data.message,
    ].join('\n');
    await mailer.sendMail({
      from: env.EMAIL_USER,
      to: env.CONTACT_TO_EMAIL,
      replyTo: { name: fullName, address: data.email },
      subject: `New website enquiry: ${data.service} — ${fullName}`,
      text,
    });
    response.json({ ok: true, data: { delivered: true } });
  } catch (error) { next(error); }
});

router.post('/newsletter', async (request, response, next) => {
  try {
    const { email } = newsletterSchema.parse(request.body);
    requireEmailConfiguration();
    await NewsletterSubscriber.updateOne(
      { email: email.toLowerCase() },
      { $setOnInsert: { email: email.toLowerCase(), source: 'website', status: 'subscribed' } },
      { upsert: true },
    );
    await mailer.sendMail({
      from: env.EMAIL_USER,
      to: email,
      subject: 'You are on the Beltuz newsletter list',
      text: 'Thank you for subscribing to Beltuz updates. We will share occasional product, technology, and company news.',
    });
    response.json({ ok: true, data: { subscribed: true } });
  } catch (error) { next(error); }
});

export default router;
