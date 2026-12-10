'use client';

import { useDispatch, useSelector } from 'react-redux';
import { useEffect, useRef } from 'react';
import Link from 'next/link';
import posthog from 'posthog-js';
import { AlertCircle, ArrowRight, CheckCircle2, Loader2 } from 'lucide-react';
import { submitEnquiry, updateField, setErrors } from '@/redux/slices/contactSlice';
import { validateContactForm } from '@/lib/validators';
import { services } from '@/data/services';

const budgets = [
  'Not sure yet',
  'Under ₹50,000',
  '₹50,000 – ₹1,50,000',
  '₹1,50,000 – ₹5,00,000',
  '₹5,00,000+',
  'Ongoing retainer',
];

const fieldBase =
  'w-full rounded-xl border bg-white px-3.5 py-3 text-[13.5px] text-ink-900 outline-none transition-colors placeholder:text-mist-400';

export default function ContactForm({ compact = false, defaultService = '' }) {
  const dispatch = useDispatch();
  const { form, errors, status, error, submittedName } = useSelector((s) => s.contact);
  const formRef = useRef(null);

  useEffect(() => {
    if (defaultService) dispatch(updateField({ name: 'service', value: defaultService }));
  }, [defaultService, dispatch]);

  useEffect(() => {
    if (status === 'succeeded') {
      const el = document.getElementById('contact-form-top');
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [status]);

  const onChange = (event) => {
    const { name, value, type, checked } = event.target;
    dispatch(updateField({ name, value: type === 'checkbox' ? checked : value }));
  };

  const onSubmit = (event) => {
    event.preventDefault();
    const validation = validateContactForm(form);
    dispatch(setErrors(validation));
    if (Object.keys(validation).length) {
      const firstKey = Object.keys(validation)[0];
      const field = formRef.current?.querySelector(`[name="${firstKey}"]`);
      if (field) field.focus();
      return;
    }
    dispatch(
      submitEnquiry({
        ...form,
        firstName: form.firstName.trim(),
        lastName: form.lastName.trim(),
        email: form.email.trim(),
        phone: form.phone.trim(),
        message: form.message.trim(),
      })
    )
      .unwrap()
      .then(() => posthog.capture('contact_enquiry_submitted', { service: form.service, budget: form.budget || null, compact }))
      .catch(() => {});
  };

  if (status === 'succeeded') {
    return (
      <div
        id="contact-form-top"
        className="rounded-3xl border border-emerald-200 bg-emerald-50/60 p-8 text-center"
        role="status"
        aria-live="polite"
      >
        <span className="mx-auto inline-flex h-14 w-14 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-600">
          <CheckCircle2 size={26} strokeWidth={2} />
        </span>
        <h3 className="mt-5 font-display text-[20px] font-semibold text-ink-900">
          Thank you{submittedName ? `, ${submittedName}` : ''} — message received.
        </h3>
        <p className="mx-auto mt-2 max-w-md text-[13.5px] leading-relaxed text-mist-500">
          We have your enquiry and will respond within one working day. For anything urgent, call
          <a href="tel:+919477542637" className="font-semibold text-ink-900"> +91 94775 42637</a> during
          office hours (Mon–Sat, 10:30 AM – 7:00 PM).
        </p>
        <div className="mt-5 flex flex-wrap justify-center gap-2.5">
          <a
            href="https://wa.me/919477542637"
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-full bg-ink-950 px-5 py-2.5 text-[12.5px] font-semibold text-white"
          >
            Message on WhatsApp
          </a>
          <Link
            href="/portfolio"
            className="rounded-full border border-ink-900/15 px-5 py-2.5 text-[12.5px] font-semibold text-ink-900"
          >
            Browse solution blueprints
          </Link>
        </div>
      </div>
    );
  }

  return (
    <form ref={formRef} onSubmit={onSubmit} noValidate id="contact-form-top" className="scroll-mt-28">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="font-display text-[19px] font-semibold text-ink-900">
            {compact ? 'Project enquiry' : 'Tell us about your project'}
          </h2>
          <p className="mt-1.5 text-[12.5px] text-mist-500">
            Fields marked <span className="text-rose-500">*</span> are required. We reply within one
            working day.
          </p>
        </div>
      </div>

      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        <Field label="First name" name="firstName" required error={errors.firstName}>
          <input
            id="firstName"
            name="firstName"
            type="text"
            autoComplete="given-name"
            value={form.firstName}
            onChange={onChange}
            placeholder="Ananya"
            aria-invalid={Boolean(errors.firstName)}
            aria-describedby={errors.firstName ? 'firstName-error' : undefined}
            className={`${fieldBase} ${errors.firstName ? 'border-rose-300 focus:border-rose-400' : 'border-ink-900/10 focus:border-electric-500/60'}`}
          />
        </Field>

        <Field label="Last name" name="lastName" error={errors.lastName}>
          <input
            id="lastName"
            name="lastName"
            type="text"
            autoComplete="family-name"
            value={form.lastName}
            onChange={onChange}
            placeholder="Sharma"
            className={`${fieldBase} ${errors.lastName ? 'border-rose-300' : 'border-ink-900/10 focus:border-electric-500/60'}`}
          />
        </Field>

        <Field label="Email address" name="email" required error={errors.email}>
          <input
            id="email"
            name="email"
            type="email"
            inputMode="email"
            autoComplete="email"
            value={form.email}
            onChange={onChange}
            placeholder="you@company.com"
            aria-invalid={Boolean(errors.email)}
            aria-describedby={errors.email ? 'email-error' : undefined}
            className={`${fieldBase} ${errors.email ? 'border-rose-300 focus:border-rose-400' : 'border-ink-900/10 focus:border-electric-500/60'}`}
          />
        </Field>

        <Field label="Phone / WhatsApp" name="phone" required error={errors.phone}>
          <input
            id="phone"
            name="phone"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            value={form.phone}
            onChange={onChange}
            placeholder="+91 90000 00000"
            aria-invalid={Boolean(errors.phone)}
            aria-describedby={errors.phone ? 'phone-error' : undefined}
            className={`${fieldBase} ${errors.phone ? 'border-rose-300 focus:border-rose-400' : 'border-ink-900/10 focus:border-electric-500/60'}`}
          />
        </Field>

        <Field label="Company / organisation" name="company">
          <input
            id="company"
            name="company"
            type="text"
            autoComplete="organization"
            value={form.company}
            onChange={onChange}
            placeholder="Optional"
            className={`${fieldBase} border-ink-900/10 focus:border-electric-500/60`}
          />
        </Field>

        <Field label="Service needed" name="service" required error={errors.service}>
          <select
            id="service"
            name="service"
            value={form.service}
            onChange={onChange}
            aria-invalid={Boolean(errors.service)}
            aria-describedby={errors.service ? 'service-error' : undefined}
            className={`${fieldBase} appearance-none pr-9 ${errors.service ? 'border-rose-300' : 'border-ink-900/10 focus:border-electric-500/60'}`}
          >
            <option value="">Select a service</option>
            {services.map((s) => (
              <option key={s.slug} value={s.title}>
                {s.title}
              </option>
            ))}
            <option value="Multiple services">Multiple services</option>
            <option value="Something else">Something else</option>
          </select>
        </Field>

        <Field label="Estimated budget" name="budget" className="sm:col-span-2">
          <select
            id="budget"
            name="budget"
            value={form.budget}
            onChange={onChange}
            className={`${fieldBase} appearance-none border-ink-900/10 pr-9 focus:border-electric-500/60`}
          >
            <option value="">Prefer not to say</option>
            {budgets.map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </select>
        </Field>

        <Field label="Project description" name="message" required error={errors.message} className="sm:col-span-2">
          <textarea
            id="message"
            name="message"
            rows={5}
            value={form.message}
            onChange={onChange}
            placeholder="What are you building, what problem should it solve, and is there a deadline?"
            aria-invalid={Boolean(errors.message)}
            aria-describedby={errors.message ? 'message-error' : undefined}
            className={`${fieldBase} resize-y ${errors.message ? 'border-rose-300 focus:border-rose-400' : 'border-ink-900/10 focus:border-electric-500/60'}`}
          />
          <div className="mt-1.5 flex justify-between text-[11px] text-mist-400">
            <span>At least 20 characters</span>
            <span>{form.message.length}/2000</span>
          </div>
        </Field>
      </div>

      <label className="mt-5 flex cursor-pointer items-start gap-2.5">
        <input
          type="checkbox"
          id="consent"
          name="consent"
          aria-label="I agree to Beltus contacting me about this enquiry"
          checked={form.consent}
          onChange={onChange}
          aria-invalid={Boolean(errors.consent)}
          className="mt-0.5 h-4 w-4 shrink-0 rounded border-ink-900/20 text-electric-600 focus:ring-electric-500/40"
        />
        <span className="text-[12px] leading-relaxed text-mist-500">
          I agree to Beltus contacting me about this enquiry and accept the{' '}
          <a href="/privacy-policy" className="font-medium text-ink-900 underline decoration-dotted">
            privacy policy
          </a>
          . <span className="text-rose-500">*</span>
        </span>
      </label>
      {errors.consent ? (
        <p id="consent-error" role="alert" className="mt-1.5 text-[11.5px] text-rose-500">
          {errors.consent}
        </p>
      ) : null}

      {status === 'failed' && error ? (
        <div
          role="alert"
          className="mt-4 flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-[12.5px] text-rose-700"
        >
          <AlertCircle size={15} className="mt-0.5 shrink-0" />
          <span>{error}</span>
        </div>
      ) : null}

      <div className="mt-6 flex flex-wrap items-center gap-3">
        <button type="submit" disabled={status === 'loading'} className="btn-primary group text-[13.5px] disabled:opacity-70">
          <span className="relative z-10 inline-flex items-center gap-2">
            {status === 'loading' ? (
              <>
                <Loader2 size={15} className="animate-spin" /> Sending…
              </>
            ) : (
              <>
                Send enquiry
                <ArrowRight size={15} className="transition-transform group-hover:translate-x-1" />
              </>
            )}
          </span>
        </button>
        <p className="text-[11.5px] text-mist-400">
          Or email{' '}
          <a href="mailto:contact.beltuz@gmail.com" className="font-medium text-ink-900">
            contact.beltuz@gmail.com
          </a>
        </p>
      </div>
    </form>
  );
}

function Field({ label, name, required, error, children, className = '' }) {
  return (
    <div className={className}>
      <label htmlFor={name} className="mb-1.5 block text-[12px] font-semibold text-ink-900">
        {label} {required ? <span className="text-rose-500">*</span> : null}
      </label>
      {children}
      {error ? (
        <p id={`${name}-error`} role="alert" className="mt-1.5 flex items-center gap-1 text-[11.5px] text-rose-500">
          <AlertCircle size={11} /> {error}
        </p>
      ) : null}
    </div>
  );
}
