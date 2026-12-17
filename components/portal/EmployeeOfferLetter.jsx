'use client';

import { useEffect, useState } from 'react';
import { Download, Eye, Mail, X } from 'lucide-react';
import { apiRequest } from '@/lib/api/client';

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

export function OfferLetterFields({ values = {}, employment, onEmploymentChange }) {
  const employmentField = (name) => employment
    ? { value: employment[name], onChange: (event) => onEmploymentChange(name, event.target.value) }
    : { defaultValue: values[name] };
  return <>
    <div className="crm-form-grid">
      <label>Issue date<input name="offer-issueDate" type="date" defaultValue={values.issueDate} required /></label>
      <label>Joining date<input name="offer-joiningDate" type="date" defaultValue={values.joiningDate} required /></label>
      <label className="crm-form-wide">Employee full name<input name="offer-fullName" maxLength={160} defaultValue={values.fullName} required /></label>
      <label className="crm-form-wide">Employee address<textarea name="offer-address" rows={2} maxLength={500} defaultValue={values.address} required /></label>
      <label>Designation<input name="offer-designation" maxLength={100} {...employmentField('designation')} required /></label>
      <label>Department<input name="offer-department" maxLength={100} {...employmentField('department')} required /></label>
      <label>Probation period<select name="offer-probationMonths" defaultValue={values.probationMonths || ''} required>
        <option value="">Select a duration</option>
        <option value="3">3 months</option>
        <option value="6">6 months</option>
      </select></label>
      <label>Monthly salary (₹)<input name="offer-monthlySalary" type="number" min="0" max="999999999.99" step="0.01" defaultValue={values.monthlySalary} required /></label>
      <label>Annual CTC (₹)<input name="offer-annualCtc" type="number" min="0" max="999999999.99" step="0.01" defaultValue={values.annualCtc} required /></label>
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

export function OfferLetterModal({ employee, onClose, onSaved }) {
  const [record, setRecord] = useState(employee);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const path = `/employees/${employee.id}/offer-letter`;
  const [emailWorkerOnline, setEmailWorkerOnline] = useState();
  const pending = Boolean(record.offerLetter && record.offerLetterEmail?.status === 'pending');

  useEffect(() => {
    if (!pending) return;
    const controller = new AbortController();
    const refreshDelivery = async () => {
      try {
        const result = await apiRequest(`/employees/${employee.id}`, { signal: controller.signal, cache: 'no-store' });
        if (!controller.signal.aborted) {
          setRecord(result.employee);
          setEmailWorkerOnline(result.emailWorkerOnline);
        }
      } catch {
        // Check again on the next interval while delivery is queued.
      }
    };
    void refreshDelivery();
    const timer = setInterval(refreshDelivery, 4000);
    return () => {
      controller.abort();
      clearInterval(timer);
    };
  }, [employee.id, pending]);

  const submit = async (body) => {
    setBusy(true);
    setError('');
    try {
      const result = await apiRequest(body ? path : `${path}/resend`, {
        method: 'POST', ...(body && { body: JSON.stringify(body) }),
      });
      setRecord(result.employee);
      setEmailWorkerOnline(result.emailWorkerOnline);
      onSaved(result.employee);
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
          <p>{employee.name} · {employee.employeeId}</p>
          <p>The PDF will appear in the employee portal and be emailed to {employee.email}.</p>
        </div>
        <button className="crm-icon-button" type="button" onClick={() => { onSaved(record); onClose(); }} disabled={busy} aria-label="Close offer letter"><X size={18} /></button>
      </div>
      <form className="crm-contact-form" onSubmit={(event) => {
        event.preventDefault();
        void submit(readOfferLetter(new FormData(event.currentTarget)));
      }}>
        <OfferLetterFields values={record.offerLetter} />
        {error && <p role="alert">{error}</p>}
        {record.offerLetter && <p role="status">
          {pending
            ? emailWorkerOnline === false ? 'Offer letter saved. The email is waiting for the background worker.' : 'Offer letter saved. Email queued.'
            : record.offerLetterEmail?.status === 'sent'
              ? 'Offer letter accepted by the email provider.' : record.offerLetterEmail?.lastError || 'Offer letter saved.'}
        </p>}
        <div className="crm-form-actions">
          {record.offerLetter && <button type="button" className="crm-secondary-button" onClick={() => submit()} disabled={busy}>{pending ? 'Retry queued email' : 'Resend PDF'}</button>}
          <button type="submit" className="crm-primary-button" disabled={busy || pending}><Mail size={16} /> {busy ? 'Saving…' : 'Generate and send'}</button>
        </div>
      </form>
      {record.offerLetter && <PdfActions path={`${path}/pdf`} employeeId={employee.employeeId} />}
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
