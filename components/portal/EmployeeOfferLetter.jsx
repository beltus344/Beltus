'use client';

import { useRefreshState } from './PortalRefresh';
import PortalAlert, { PortalLoadError } from './PortalAlert';

import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Download, Eye, FileSignature, Mail, RefreshCw, X } from 'lucide-react';
import { apiRequest } from '@/lib/api/client';
import { offerLetterValues, updateOfferLetterField } from '@/lib/employee-offer.mjs';
import OfferLetterPreview, { downloadOfferLetter } from './OfferLetterPreview';
import styles from './OfferLetter.module.css';

export function readOfferLetter(form) {
  const get = (key) => String(form.get(`offer-${key}`) || '').trim();
  return {
    issueDate: get('issueDate'),
    fullName: get('fullName'),
    address: get('address'),
    designation: get('designation'),
    department: get('department'),
    joiningDate: get('joiningDate'),
    monthlySalary: Number(get('monthlySalary')),
    annualCtc: Number(get('annualCtc')),
    probationMonths: Number(get('probationMonths')),
  };
}

export function OfferLetterFields({ values, onFieldChange, disabled = false }) {
  const field = (name) => ({
    value: values[name] ?? '', disabled, onChange: (event) => onFieldChange(name, event.target.value),
  });
  return <>
    <div className="crm-form-grid">
      <label>Issue date<input name="offer-issueDate" type="date" {...field('issueDate')} required /></label>
      <label>Joining date<input name="offer-joiningDate" type="date" {...field('joiningDate')} required /></label>
      <label className="crm-form-wide">Employee full name<input name="offer-fullName" maxLength={160} {...field('fullName')} required /></label>
      <label className="crm-form-wide">Employee address<textarea name="offer-address" rows={2} maxLength={500} {...field('address')} required /></label>
      <label>Designation<input name="offer-designation" maxLength={100} {...field('designation')} required /></label>
      <label>Department<input name="offer-department" maxLength={100} {...field('department')} required /></label>
      <label>Probation period<select name="offer-probationMonths" {...field('probationMonths')} required>
        <option value="">Select a duration</option>
        <option value="3">3 months</option>
        <option value="6">6 months</option>
      </select></label>
      <label>Monthly salary (₹)<input name="offer-monthlySalary" type="number" min="0" max="999999999.99" step="0.01" {...field('monthlySalary')} required /></label>
      <label>Annual CTC (₹)<input name="offer-annualCtc" type="number" min="0" max="999999999.99" step="0.01" {...field('annualCtc')} required /></label>
    </div>
  </>;
}

function PdfActions({ path, employeeId, personal = false }) {
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [preview, setPreview] = useState(null);
  const request = useRef(null);

  useEffect(() => () => request.current?.abort(), []);

  const open = async (action) => {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setBusy(action);
    setError('');
    try {
      const blob = await apiRequest(path, {
        signal: controller.signal, cache: 'no-store', responseType: 'blob', headers: { Accept: 'application/pdf' },
      });
      if (blob.type?.split(';')[0] !== 'application/pdf' || await blob.slice(0, 5).text() !== '%PDF-') {
        throw new Error('Invalid PDF');
      }
      if (controller.signal.aborted) return;
      const id = (employeeId || '').replace(/[^a-zA-Z0-9_-]/g, '') || 'employee';
      const file = new File([blob], `Beltus-Offer-Letter-${id}.pdf`, { type: 'application/pdf' });
      if (action === 'view') setPreview(file);
      else downloadOfferLetter(file);
    } catch (err) {
      if (!controller.signal.aborted) {
        setError(err.status === 401 ? 'Your session has expired. Please sign in again.'
          : err.status === 404 ? 'No offer letter is available yet. Please check with your admin.'
            : 'Could not load the offer letter. Please try again.');
      }
    } finally {
      request.current = null;
      if (!controller.signal.aborted) setBusy('');
    }
  };

  return <>
    <div className={personal ? styles.actions : 'crm-form-actions'} aria-busy={Boolean(busy)}>
      <button type="button" className={personal ? 'crm-primary-button' : 'crm-secondary-button'} onClick={() => open('view')} disabled={Boolean(busy)}>
        <Eye size={16} /> {busy === 'view' ? 'Opening…' : 'View PDF'}
      </button>
      <button type="button" className="crm-secondary-button" onClick={() => open('download')} disabled={Boolean(busy)}>
        <Download size={16} /> {busy === 'download' ? 'Saving…' : 'Download PDF'}
      </button>
    </div>
    <PortalAlert title="Offer letter unavailable" message={error} onDismiss={() => setError('')} />
    {preview && <OfferLetterPreview file={preview} onClose={() => setPreview(null)} />}
  </>;
}

function deliveryMessage({ employee, emailWorkerOnline }) {
  const delivery = employee.offerLetterEmail;
  switch (delivery?.status) {
    case 'pending': return emailWorkerOnline === false
      ? 'Email queued. The email worker is offline. Retry the email or check the server email settings.'
      : 'Offer letter saved. Email queued.';
    case 'sending': return 'Sending the saved PDF…';
    case 'sent': return delivery.sentAt
      ? `The email provider accepted the offer letter on ${new Date(delivery.sentAt).toLocaleString('en-IN')}.`
      : 'The email provider accepted the offer letter.';
    case 'failed': return delivery.lastError || 'Email failed. Use Resend PDF to try again.';
    default: return 'Offer letter saved.';
  }
}

export function OfferLetterModal({ employee, onClose, onSaved }) {
  const [result, setResult] = useState(null);
  const [draft, setDraft] = useRefreshState('offer.draft.' + employee.id, null);
  const [reload, setReload] = useState(0);
  const [loadError, setLoadError] = useState('');
  const [showDelivery, setShowDelivery] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const employeePath = `/employees/${employee.id}`;
  const path = `${employeePath}/offer-letter`;
  const record = result?.employee;
  const status = record?.offerLetterEmail?.status;
  const sending = status === 'sending';
  const initial = record && offerLetterValues(record);
  const values = draft ?? initial;
  const profileChanged = Object.keys(record?.offerLetterUpdates ?? {}).length > 0;
  const changed = profileChanged || Boolean(draft && initial && Object.keys(initial).some((key) => draft[key] !== initial[key]));

  useEffect(() => {
    if (busy || (record && status !== 'pending' && status !== 'sending')) return;
    const controller = new AbortController();
    let timer;
    const refresh = async () => {
      try {
        const fresh = await apiRequest(employeePath, { signal: controller.signal, cache: 'no-store' });
        if (!controller.signal.aborted) {
          setResult(fresh);
          setLoadError('');
        }
      } catch (requestError) {
        if (controller.signal.aborted) return;
        setLoadError(requestError.message || 'Could not load the offer letter.');
        if (record) timer = setTimeout(refresh, 4000);
      }
    };
    timer = setTimeout(refresh, record ? 4000 : 0);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [employeePath, record, status, busy, reload]);

  const submit = async (body) => {
    if (busy || sending) return;
    setBusy(true);
    setError('');
    try {
      const updated = await apiRequest(body ? path : `${path}/resend`, {
        method: 'POST', ...(body && { body: JSON.stringify(body) }),
      });
      setResult(updated);
      setShowDelivery(true);
      setDraft(null);
      setLoadError('');
      onSaved(updated.employee);
    } catch (requestError) {
      setError(requestError.fields?.[0]?.message || requestError.message);
    } finally {
      setBusy(false);
    }
  };

  return <div className="crm-modal-backdrop">
    <section className="crm-modal crm-profile-modal" role="dialog" aria-modal="true" aria-labelledby="employee-offer-letter-title">
      <div className="crm-modal-heading">
        <div>
          <h2 id="employee-offer-letter-title">Offer letter</h2>
          <p>{record?.name ?? employee.name} · {record?.employeeId ?? employee.employeeId}</p>
          {record && <p>The PDF will appear in the employee portal and be emailed to {record.email}.</p>}
        </div>
        <button className="crm-icon-button" type="button" onClick={() => { if (record) onSaved(record); onClose(); }} disabled={busy} aria-label="Close offer letter"><X size={18} /></button>
      </div>
      {loadError ? <PortalLoadError title="Could not load offer letter" message={loadError} onRetry={() => {
        setLoadError('');
        setReload((current) => current + 1);
      }} /> : !record && <p role="status">Loading offer letter…</p>}
      {record && <form className="crm-contact-form" onSubmit={(event) => {
        event.preventDefault();
        void submit(readOfferLetter(new FormData(event.currentTarget)));
      }}>
        <OfferLetterFields values={values} disabled={busy} onFieldChange={(name, value) => {
          setDraft((current) => updateOfferLetterField(current ?? initial, name, value));
        }} />
        <PortalAlert title="Offer letter could not be sent" message={error} onDismiss={() => setError('')} />
        {!busy && record.offerLetter && !changed && (showDelivery
          ? <PortalAlert tone={status === 'failed' ? 'error' : 'success'} title={status === 'failed' ? 'Offer letter email failed' : 'Offer letter saved'}
              message={deliveryMessage(result)} onDismiss={() => setShowDelivery(false)} />
          : <p role="status">{deliveryMessage(result)}</p>)}
        {record.offerLetterNeedsRefresh && !changed && !sending && <p className="crm-form-wide">
          Resending will apply the new layout to the saved offer and replace the PDF in the employee portal.
          The dates and employment terms will stay the same.
        </p>}
        {record.offerLetter && changed && <p className="crm-form-wide" role="status">
          {profileChanged && 'The form includes updated employee details. '}
          The current PDF still shows the previous version. Use <strong>Generate and send</strong> to replace it in the employee portal and email the updated PDF.
        </p>}
        <div className="crm-form-actions">
          {record.offerLetter && <button type="button" className="crm-secondary-button" onClick={() => submit()} disabled={busy || sending || changed}>{status === 'pending' ? 'Retry queued email' : 'Resend PDF'}</button>}
          <button type="submit" className="crm-primary-button" disabled={busy || sending}><Mail size={16} /> {busy ? 'Sending…' : 'Generate and send'}</button>
        </div>
      </form>}
      {record?.offerLetter && <PdfActions path={`${path}/pdf`} employeeId={record.employeeId} />}
    </section>
  </div>;
}

export function MyOfferLetter({ employeeId }) {
  const [letter, setLetter] = useState(null);
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    let timer;
    let pending = false;
    const refresh = async () => {
      if (pending) return;
      clearTimeout(timer);
      pending = true;
      try {
        const data = await apiRequest('/employees/me/offer-letter', { signal: controller.signal, cache: 'no-store' });
        if (controller.signal.aborted) return;
        setLetter(data);
        setError(false);
        if (!data.available) timer = setTimeout(refresh, 30_000);
      } catch {
        if (!controller.signal.aborted) setError(true);
      } finally {
        pending = false;
      }
    };
    void refresh();
    window.addEventListener('focus', refresh);
    return () => {
      controller.abort();
      clearTimeout(timer);
      window.removeEventListener('focus', refresh);
    };
  }, [retry]);

  const retryCheck = () => { setError(false); setRetry((value) => value + 1); };
  const issueDate = letter?.issueDate && new Date(letter.issueDate);
  return <section className={styles.card} aria-labelledby="my-offer-title">
    <div className={styles.intro}>
      <span className={styles.stamp}><FileSignature size={23} /></span>
      {letter?.available && <span className={styles.ready}><CheckCircle2 size={14} /> Available</span>}
    </div>
    <div>
      <h2 id="my-offer-title">Offer letter</h2>
      {letter?.available ? <p>{issueDate && !Number.isNaN(issueDate.getTime())
        ? `Issued on ${issueDate.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })}`
        : 'Your offer letter is ready.'}</p>
        : !error && <p role="status">{letter ? 'Your admin has not issued an offer letter yet.' : 'Checking for your offer letter…'}</p>}
    </div>
    {letter?.available && <PdfActions path="/employees/me/offer-letter/pdf" employeeId={employeeId} personal />}
    {error && <PortalLoadError title="Offer letter unavailable" message="Could not check for your offer letter." onRetry={retryCheck} />}
    {!error && letter && !letter.available && <button type="button" className="crm-secondary-button" onClick={retryCheck}>
      <RefreshCw size={15} /> Check again
    </button>}
  </section>;
}
