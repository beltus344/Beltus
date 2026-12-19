'use client';

import { useEffect, useState } from 'react';
import { Download, Eye, Mail, X } from 'lucide-react';
import { apiRequest } from '@/lib/api/client';
import { offerLetterValues, updateOfferLetterField } from '@/lib/employee-offer.mjs';

const apiBase = (process.env.NEXT_PUBLIC_CRM_API_URL || '/api/v1').replace(/\/$/, '');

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

function PdfActions({ path, employeeId }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const download = async () => {
    setBusy(true);
    setError('');
    try {
      const blob = await apiRequest(path, { responseType: 'blob' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      const id = (employeeId || '').replace(/[^a-zA-Z0-9_-]/g, '') || 'employee';
      link.download = `Beltus-Offer-Letter-${id}.pdf`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 30_000);
    } catch {
      setError('The offer letter could not be downloaded. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return <>
    <div className="crm-form-actions">
      <a className="crm-secondary-button" href={apiBase + path} target="_blank" rel="noopener noreferrer"><Eye size={16} /> View PDF</a>
      <button type="button" className="crm-secondary-button" onClick={download} disabled={busy}><Download size={16} /> Download PDF</button>
    </div>
    {error && <p role="alert">{error}</p>}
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
  const [draft, setDraft] = useState(null);
  const [reload, setReload] = useState(0);
  const [loadError, setLoadError] = useState('');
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
  const changed = profileChanged || Boolean(draft && Object.keys(initial).some((key) => draft[key] !== initial[key]));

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
      {loadError ? <div role="alert">
        <p>{loadError}</p>
        <button type="button" className="crm-secondary-button" onClick={() => {
          setLoadError('');
          setReload((current) => current + 1);
        }}>Try again</button>
      </div> : !record && <p role="status">Loading offer letter…</p>}
      {record && <form className="crm-contact-form" onSubmit={(event) => {
        event.preventDefault();
        void submit(readOfferLetter(new FormData(event.currentTarget)));
      }}>
        <OfferLetterFields values={values} disabled={busy} onFieldChange={(name, value) => {
          setDraft((current) => updateOfferLetterField(current ?? initial, name, value));
        }} />
        {error && <p role="alert">{error}</p>}
        {!busy && record.offerLetter && !changed && <p role={status === 'failed' ? 'alert' : 'status'}>{deliveryMessage(result)}</p>}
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
  const [available, setAvailable] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    const refresh = () => apiRequest('/employees/me/offer-letter', { signal: controller.signal, cache: 'no-store' })
      .then((data) => { setAvailable(data.available); setError(''); })
      .catch(() => { if (!controller.signal.aborted) setError('Offer letter availability could not be checked.'); });
    void refresh();
    window.addEventListener('focus', refresh);
    return () => {
      controller.abort();
      window.removeEventListener('focus', refresh);
    };
  }, []);

  return <section className="crm-panel crm-full-panel">
    <h2>Offer letter</h2>
    {available && <PdfActions path="/employees/me/offer-letter/pdf" employeeId={employeeId} />}
    {error ? <p role="alert">{error}</p> : !available && <p role="status">
      {available === null ? 'Checking for your offer letter…' : 'Your offer letter will appear here once it is issued.'}
    </p>}
  </section>;
}
