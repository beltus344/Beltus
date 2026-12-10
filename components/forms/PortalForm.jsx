'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import posthog from 'posthog-js';
import { ArrowLeft, ArrowRight, BriefcaseBusiness, Building2, LockKeyhole, UserRound } from 'lucide-react';
import { createPortalSession } from '@/lib/portalAuth';
import { apiRequest } from '@/lib/api';
import PasswordInput from '@/components/ui/PasswordInput';

const fieldClass =
  'mt-2 w-full rounded-xl border border-ink-900/10 bg-white px-4 py-3.5 text-[14px] text-ink-900 outline-none transition placeholder:text-mist-400 focus:border-electric-500/60 focus:ring-4 focus:ring-electric-500/10';

export default function PortalForm() {
  const router = useRouter();
  const [notice, setNotice] = useState('');
  const [noticeType, setNoticeType] = useState('error');
  const [submitting, setSubmitting] = useState(false);
  const [loginType, setLoginType] = useState('admin');
  const [recoveryStep, setRecoveryStep] = useState('login');
  const [recoveryEmail, setRecoveryEmail] = useState('');
  const [recoveryNotice, setRecoveryNotice] = useState('');
  const [recoveryNoticeType, setRecoveryNoticeType] = useState('success');

  const handleSubmit = async (event) => {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const identifier = String(formData.get('identifier') || '').trim();
    const password = String(formData.get('password') || '');

    setSubmitting(true);
    try {
      const user = await createPortalSession(identifier, password, loginType);
      if (user?.id) {
        posthog.identify(String(user.id), {
          email: user.email,
          name: user.name,
          role: user.role,
          employee_id: user.employeeId,
        });
      }
      posthog.capture('portal_login_succeeded', { login_type: loginType, role: user?.role });
      setNoticeType('success');
      setNotice('Login successful. Opening your portal…');
      router.push('/portal');
    } catch (error) {
      posthog.capture('portal_login_failed', { login_type: loginType });
      setNoticeType('error');
      setNotice(error.message || 'Employee ID or password is incorrect. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const requestResetLink = async (event) => {
    event.preventDefault();
    const email = String(new FormData(event.currentTarget).get('email') || '').trim();
    setSubmitting(true);
    setRecoveryNotice('');
    try {
      const result = await apiRequest('/auth/forgot-password', {
        method: 'POST', body: JSON.stringify({ email }),
      });
      posthog.capture('password_reset_requested');
      setRecoveryEmail(email);
      setRecoveryStep('sent');
      setRecoveryNotice(result.message || 'If an active account uses that email, a password reset link has been sent.');
      setRecoveryNoticeType('success');
    } catch (error) {
      setRecoveryNotice(error.message || 'Could not send a reset link. Please try again.');
      setRecoveryNoticeType('error');
    } finally { setSubmitting(false); }
  };

  const returnToLogin = () => {
    setRecoveryStep('login');
    setRecoveryNotice('');
  };

  return (
    <div className="grid overflow-hidden rounded-[2rem] border border-ink-900/[0.08] bg-white shadow-[0_35px_100px_-55px_rgba(6,12,28,0.35)] lg:grid-cols-[0.92fr_1.08fr]">
      <aside className="relative hidden overflow-hidden bg-ink-950 p-10 text-white lg:flex lg:flex-col lg:justify-between xl:p-14">
        <div aria-hidden="true" className="absolute -right-20 -top-24 h-80 w-80 rounded-full bg-electric-500/20 blur-3xl" />
        <div aria-hidden="true" className="absolute -bottom-36 -left-24 h-80 w-80 rounded-full bg-violet-500/15 blur-3xl" />
        <div className="relative">
          <span className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.05] px-3.5 py-2 text-[11px] font-semibold uppercase tracking-[0.17em] text-electric-200">
            <LockKeyhole size={13} /> Beltus Access
          </span>
          <h2 className="mt-10 max-w-sm font-display text-4xl font-semibold leading-[1.08] tracking-tight xl:text-[2.8rem]">
            A clearer way to move your work forward.
          </h2>
          <p className="mt-5 max-w-sm text-[14px] leading-relaxed text-mist-300">
            Sign in to access your Beltus workspace and account overview.
          </p>
        </div>
        <p className="relative mt-12 text-[12px] text-mist-400">Innovative Today, Transform Tomorrow.</p>
      </aside>

      <div className="px-6 py-9 sm:px-10 sm:py-12 xl:px-14 xl:py-14">
        <div className="mx-auto max-w-md">
          <span className="eyebrow eyebrow-light">
            <span className="h-1.5 w-1.5 rounded-full bg-electric-500" />
            Access Portal
          </span>
          <h1 className="mt-5 font-display text-3xl font-semibold tracking-tight text-ink-950 sm:text-[2.5rem]">
            {recoveryStep === 'login' ? 'Welcome back' : recoveryStep === 'sent' ? 'Check your email' : 'Reset your password'}
          </h1>
          <p className="mt-2 text-[14px] leading-relaxed text-mist-500">
            {recoveryStep === 'login' ? 'Log in to continue to your Beltus portal.' : recoveryStep === 'sent' ? 'If the address belongs to an active account, a secure reset link is on its way.' : 'Enter the email registered to your Beltus account.'}
          </p>

          {recoveryStep === 'login' && <div className="mt-8 grid grid-cols-3 gap-2 rounded-2xl bg-mist-50 p-1.5" role="tablist" aria-label="Choose account type">
            {[
              { id: 'admin', label: 'Admin', Icon: BriefcaseBusiness },
              { id: 'employee', label: 'Employee', Icon: UserRound },
              { id: 'client', label: 'Client', Icon: Building2 },
            ].map(({ id, label, Icon }) => <button key={id} type="button" role="tab" aria-selected={loginType === id} onClick={() => { setLoginType(id); setNotice(''); }} className={`flex min-h-11 min-w-0 flex-col items-center justify-center gap-1 rounded-xl px-1 py-1.5 text-[12px] sm:flex-row sm:gap-1.5 sm:px-2 font-semibold transition ${loginType === id ? 'bg-white text-ink-900 shadow-sm' : 'text-mist-500 hover:text-ink-800'}`}><Icon size={14} />{label}</button>)}
          </div>}
          {recoveryStep === 'login' ? <form className="mt-5 space-y-5" onSubmit={handleSubmit}>
            <label className="block text-[13px] font-semibold text-ink-800" htmlFor="portal-identifier">
              {loginType === 'admin' ? 'Admin email or ID' : `${loginType === 'employee' ? 'Employee' : 'Client'} ID or email`}
              <span className="relative block">
                <UserRound size={17} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-mist-400" aria-hidden="true" />
                <input
                  id="portal-identifier"
                  name="identifier"
                  autoComplete="username"
                  required
                  placeholder={loginType === 'admin' ? 'Admin email or ID' : `${loginType === 'employee' ? 'Employee' : 'Client'} ID or email`}
                  className={`${fieldClass} pl-10`}
                />
              </span>
            </label>

            <label className="block text-[13px] font-semibold text-ink-800" htmlFor="portal-password">
              Password
              <span className="relative block">
                <LockKeyhole size={17} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-mist-400" aria-hidden="true" />
                <PasswordInput
                  id="portal-password"
                  name="password"
                  autoComplete="current-password"
                  required
                  placeholder="Enter your password"
                  className={`${fieldClass} pl-10 pr-12`}
                />
              </span>
            </label>

            <div className="-mt-3 flex justify-end">
              <button type="button" className="text-[13px] font-semibold text-electric-600 underline decoration-electric-500/40 underline-offset-4 transition hover:text-electric-700" onClick={(event) => {
                const identifier = event.currentTarget.form?.elements?.identifier?.value || '';
                setRecoveryEmail(identifier.includes('@') ? identifier.trim() : '');
                setRecoveryNotice('');
                setRecoveryStep('request');
              }}>Forgot password?</button>
            </div>

            {notice ? (
              <p
                role="status"
                className={`rounded-xl border px-4 py-3 text-[12.5px] leading-relaxed ${
                  noticeType === 'success'
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                    : 'border-rose-200 bg-rose-50 text-rose-800'
                }`}
              >
                {notice}
              </p>
            ) : null}

            <button
              type="submit"
              className="group flex w-full items-center justify-center gap-2 rounded-full bg-electric-500 px-6 py-3.5 text-[14px] font-semibold text-white transition-all hover:-translate-y-0.5 hover:bg-electric-600 hover:shadow-[0_12px_28px_-14px_rgba(232,131,78,0.8)]"
            >
              {submitting ? 'Signing in…' : 'Log in'}
              <ArrowRight size={16} className="transition-transform group-hover:translate-x-1" />
            </button>
          </form> : recoveryStep === 'request' ? <form className="mt-6 space-y-5" onSubmit={requestResetLink}>
            <label className="block text-[13px] font-semibold text-ink-800" htmlFor="reset-email">Registered account email
              <input id="reset-email" name="email" type="email" autoComplete="email" required maxLength={254} value={recoveryEmail} onChange={(event) => setRecoveryEmail(event.target.value)} placeholder="you@example.com" className={fieldClass} />
            </label>
            {recoveryNotice && <p role="status" className={`rounded-xl border px-4 py-3 text-[12.5px] leading-relaxed ${recoveryNoticeType === 'success' ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-rose-200 bg-rose-50 text-rose-800'}`}>{recoveryNotice}</p>}
            <button type="submit" disabled={submitting} className="group flex w-full items-center justify-center gap-2 rounded-full bg-electric-500 px-6 py-3.5 text-[14px] font-semibold text-white transition hover:bg-electric-600 disabled:cursor-not-allowed disabled:opacity-60">{submitting ? 'Sending reset link…' : 'Email me a reset link'}<ArrowRight size={16} /></button>
            <button type="button" onClick={returnToLogin} className="flex w-full items-center justify-center gap-2 py-2 text-[13px] font-semibold text-mist-500 transition hover:text-ink-800"><ArrowLeft size={15} /> Back to login</button>
          </form> : <div className="mt-6 space-y-5">
            <p className="rounded-xl bg-mist-50 px-4 py-3 text-[13px] leading-relaxed text-mist-600">We sent a password reset link to <strong className="text-ink-800">{recoveryEmail}</strong> if it is registered. Open the link within 15 minutes. You can also return to login and keep using your current password.</p>
            {recoveryNotice && <p role="status" className={`rounded-xl border px-4 py-3 text-[12.5px] leading-relaxed ${recoveryNoticeType === 'success' ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-rose-200 bg-rose-50 text-rose-800'}`}>{recoveryNotice}</p>}
            <div className="flex items-center justify-between gap-3 text-[12px]"><button type="button" onClick={returnToLogin} className="inline-flex items-center gap-1.5 font-semibold text-mist-500 hover:text-ink-800"><ArrowLeft size={14} /> Back to login</button><button type="button" onClick={() => { setRecoveryNotice(''); setRecoveryStep('request'); }} className="font-semibold text-electric-600 hover:text-electric-700">Send another link</button></div>
          </div>}

          <p className="mt-7 text-center text-[12px] text-mist-400">Beltus Access Portal</p>
        </div>
      </div>
    </div>
  );
}
