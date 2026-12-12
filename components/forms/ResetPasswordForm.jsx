'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, ArrowRight, LockKeyhole } from 'lucide-react';
import PasswordInput from '@/components/ui/PasswordInput';
import { apiRequest } from '@/lib/api';

const fieldClass = 'mt-2 w-full rounded-xl border border-ink-900/10 bg-white px-4 py-3.5 text-[14px] text-ink-900 outline-none transition placeholder:text-mist-400 focus:border-electric-500/60 focus:ring-4 focus:ring-electric-500/10';

export default function ResetPasswordForm({ token = '' }) {
  const [notice, setNotice] = useState('');
  const [noticeType, setNoticeType] = useState('error');
  const [submitting, setSubmitting] = useState(false);
  const [complete, setComplete] = useState(false);

  const generatePassword = (event) => {
    const fields = event.currentTarget.form.elements;
    const bytes = globalThis.crypto.getRandomValues(new Uint8Array(24));
    const password = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
    fields.namedItem('password').value = password;
    fields.namedItem('confirmPassword').value = password;
    setNoticeType('success');
    setNotice('Password generated. Use Show password to view it and save it in your password manager before continuing.');
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const password = String(form.get('password') || '');
    const confirmPassword = String(form.get('confirmPassword') || '');
    if (password !== confirmPassword) {
      setNotice('The passwords do not match.');
      setNoticeType('error');
      return;
    }
    setSubmitting(true);
    setNotice('');
    try {
      await apiRequest('/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({ token, password }),
      });
      setComplete(true);
      setNoticeType('success');
      setNotice('Your password has been changed. You can now sign in.');
    } catch (error) {
      setNotice(error.message || 'This reset link is invalid or expired. Request a new one.');
      setNoticeType('error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="mx-auto max-w-lg rounded-[2rem] border border-ink-900/[0.08] bg-white p-6 shadow-[0_35px_100px_-55px_rgba(6,12,28,0.35)] sm:p-10">
      <span className="eyebrow eyebrow-light"><span className="h-1.5 w-1.5 rounded-full bg-electric-500" />Account security</span>
      <h1 className="mt-5 font-display text-3xl font-semibold tracking-tight text-ink-950 sm:text-[2.5rem]">
        {complete ? 'Password updated' : 'Choose a new password'}
      </h1>
      <p className="mt-2 text-[14px] leading-relaxed text-mist-500">
        {complete ? 'Your account is secured with your new password.' : 'This link can be used once before it expires.'}
      </p>

      {!complete && token && <form className="mt-7 space-y-5" onSubmit={handleSubmit}>
        <label className="block text-[13px] font-semibold text-ink-800" htmlFor="reset-password-new">New password
          <span className="relative block">
            <LockKeyhole size={17} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-mist-400" aria-hidden="true" />
            <PasswordInput id="reset-password-new" name="password" autoComplete="new-password" required minLength={12} maxLength={128} placeholder="At least 12 characters" className={`${fieldClass} pl-10 pr-12`} />
          </span>
        </label>
        <label className="block text-[13px] font-semibold text-ink-800" htmlFor="reset-password-confirm">Confirm new password
          <span className="relative block">
            <LockKeyhole size={17} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-mist-400" aria-hidden="true" />
            <PasswordInput id="reset-password-confirm" name="confirmPassword" autoComplete="new-password" required minLength={12} maxLength={128} placeholder="Enter the new password again" className={`${fieldClass} pl-10 pr-12`} />
          </span>
        </label>
        <button type="button" onClick={generatePassword} disabled={submitting} className="text-[13px] font-semibold text-ink-800 underline underline-offset-4 hover:text-electric-700 disabled:opacity-60">Generate a strong password</button>
        {notice && <p role="status" className={`rounded-xl border px-4 py-3 text-[12.5px] leading-relaxed ${noticeType === 'success' ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-rose-200 bg-rose-50 text-rose-800'}`}>{notice}</p>}
        <button type="submit" disabled={submitting} className="group flex w-full items-center justify-center gap-2 rounded-full bg-electric-500 px-6 py-3.5 text-[14px] font-semibold text-white transition hover:bg-electric-600 disabled:cursor-not-allowed disabled:opacity-60">{submitting ? 'Updating password…' : 'Change password'}<ArrowRight size={16} /></button>
      </form>}

      {!token && !complete && <p role="alert" className="mt-7 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-[13px] text-rose-800">This reset link is missing its token. Request a new password reset link.</p>}
      {notice && (complete || !token) && <p role="status" className={`mt-6 rounded-xl border px-4 py-3 text-[13px] ${noticeType === 'success' ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-rose-200 bg-rose-50 text-rose-800'}`}>{notice}</p>}
      <Link href="/login" className="mt-6 inline-flex items-center gap-2 text-[13px] font-semibold text-mist-500 transition hover:text-ink-800"><ArrowLeft size={15} /> Back to login</Link>
    </section>
  );
}
