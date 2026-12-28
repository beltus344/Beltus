'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowLeft, ArrowRight, Building2, Check, LoaderCircle, LockKeyhole, Mail, ShieldCheck, UserRound, UsersRound } from 'lucide-react';
import { createPortalSession } from '@/lib/portalAuth';
import { apiRequest } from '@/lib/api';
import PasswordInput from '@/components/ui/PasswordInput';
import PortalAlert from '@/components/portal/PortalAlert';
import styles from './PortalForm.module.css';

const accounts = [
  { id: 'admin', label: 'Admin', identifierLabel: 'Admin email or ID', Icon: ShieldCheck },
  { id: 'employee', label: 'Employee', identifierLabel: 'Employee ID or email', Icon: UsersRound },
  { id: 'client', label: 'Client', identifierLabel: 'Client ID or email', Icon: Building2 },
];

function navigateAccountTabs(event) {
  const tab = event.currentTarget;
  const group = tab.parentElement;
  let next;
  switch (event.key) {
    case 'ArrowRight': next = tab.nextElementSibling || group.firstElementChild; break;
    case 'ArrowLeft': next = tab.previousElementSibling || group.lastElementChild; break;
    case 'Home': next = group.firstElementChild; break;
    case 'End': next = group.lastElementChild; break;
    default: return;
  }
  event.preventDefault();
  next.focus();
  next.click();
}

function SubmitButton({ pending, children }) {
  return (
    <button className={styles.submit} type="submit" disabled={pending}>
      {children}
      {pending
        ? <LoaderCircle className={styles.spinner} size={19} aria-hidden="true" />
        : <ArrowRight size={19} aria-hidden="true" />}
    </button>
  );
}

export default function PortalForm({ initialLoginType = 'admin' }) {
  const router = useRouter();
  const [notice, setNotice] = useState('');
  const [noticeType, setNoticeType] = useState('error');
  const [submitting, setSubmitting] = useState(false);
  const [loginType, setLoginType] = useState(initialLoginType);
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
      const { user } = await createPortalSession(identifier, password, loginType);
      if (!user) throw new Error('Ask your admin to send new sign-in details for this client account.');
      setNoticeType('success');
      setNotice('Opening your portal…');
      router.push('/portal');
    } catch (error) {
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

  const { identifierLabel } = accounts.find(({ id }) => id === loginType);

  return (
    <div className={styles.panel}>
      <div className={styles.content} key={recoveryStep}>
        <h1 className={styles.heading}>
          {recoveryStep === 'login' ? 'Welcome back' : recoveryStep === 'sent' ? 'Check your email' : 'Reset your password'}
        </h1>
        <p className={styles.description}>
          {recoveryStep === 'login' ? 'Choose your account type to log in.' : recoveryStep === 'sent' ? 'If the address belongs to an active account, a reset link is on its way.' : 'Enter the email registered to your Beltus account.'}
        </p>

        <PortalAlert message={recoveryNotice} tone={recoveryNoticeType}
          title={recoveryNoticeType === 'success' ? 'Check your email' : 'Reset link unavailable'}
          onDismiss={() => setRecoveryNotice('')} />

        {recoveryStep === 'login' ? (
          <>
            <div className={styles.accounts} data-account={loginType} role="tablist" aria-label="Choose account type">
              {accounts.map(({ id, label, Icon }) => (
                <button
                  key={id} type="button" role="tab" id={`account-${id}`}
                  aria-selected={loginType === id} aria-controls="portal-login"
                  tabIndex={loginType === id ? 0 : -1}
                  onClick={() => { setLoginType(id); setNotice(''); }}
                  onKeyDown={navigateAccountTabs}
                >
                  <Icon size={21} aria-hidden="true" />{label}
                  <Check className={styles.check} size={14} strokeWidth={3} aria-hidden="true" />
                </button>
              ))}
            </div>
            <div id="portal-login" role="tabpanel" aria-labelledby={`account-${loginType}`}>
              <form className={styles.form} onSubmit={handleSubmit}>
                <div className={styles.field}>
                  <label htmlFor="portal-identifier">{identifierLabel}</label>
                  <div className={styles.control}>
                    <UserRound size={18} aria-hidden="true" />
                    <input
                      id="portal-identifier"
                      name="identifier"
                      autoComplete="username"
                      required
                      placeholder={identifierLabel}
                      className={styles.input}
                    />
                  </div>
                </div>

                <div className={styles.field}>
                  <label htmlFor="portal-password">Password</label>
                  <div className={styles.control}>
                    <LockKeyhole size={18} aria-hidden="true" />
                    <PasswordInput
                      id="portal-password"
                      name="password"
                      autoComplete="current-password"
                      required
                      placeholder="Enter your password"
                      className={styles.input}
                      toggleClassName={styles.visibility}
                    />
                  </div>
                  <button type="button" className={styles.link} onClick={(event) => {
                    const identifier = event.currentTarget.form?.elements?.identifier?.value || '';
                    setRecoveryEmail(identifier.includes('@') ? identifier.trim() : '');
                    setRecoveryNotice('');
                    setRecoveryStep('request');
                  }}>Forgot password?</button>
                </div>

                <PortalAlert message={notice} tone={noticeType}
                  title={noticeType === 'success' ? 'Signed in' : 'Sign-in failed'} onDismiss={() => setNotice('')} />
                <SubmitButton pending={submitting}>{submitting ? 'Signing in…' : 'Log in'}</SubmitButton>
              </form>
            </div>
          </>
        ) : recoveryStep === 'request' ? (
          <form className={styles.form} onSubmit={requestResetLink}>
            <div className={styles.field}>
              <label htmlFor="reset-email">Registered account email</label>
              <div className={styles.control}>
                <Mail size={18} aria-hidden="true" />
                <input
                  id="reset-email" name="email" type="email" autoComplete="email" required maxLength={254}
                  value={recoveryEmail} onChange={(event) => setRecoveryEmail(event.target.value)}
                  placeholder="you@example.com" className={styles.input}
                />
              </div>
            </div>
            <SubmitButton pending={submitting}>{submitting ? 'Sending reset link…' : 'Email me a reset link'}</SubmitButton>
            <button type="button" onClick={returnToLogin} className={styles.back}>
              <ArrowLeft size={16} aria-hidden="true" /> Back to login
            </button>
          </form>
        ) : (
          <>
            <p className={styles.message}>
              Check the inbox for <strong>{recoveryEmail}</strong> and open the link within 15 minutes.
              You can also return to login and keep using your current password.
            </p>
            <div className={styles.options}>
              <button type="button" onClick={returnToLogin} className={styles.back}>
                <ArrowLeft size={16} aria-hidden="true" /> Back to login
              </button>
              <button type="button" className={styles.link} onClick={() => { setRecoveryNotice(''); setRecoveryStep('request'); }}>
                Send another link
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
