'use client';

import { useEffect, useState } from 'react';
import { apiRequest } from '@/lib/api/client';
import styles from './EmployeePayments.module.css';

const currencies = Intl.supportedValuesOf('currency');
const allowances = [
  ['housing', 'House rent allowance'], ['medical', 'Medical allowance'],
  ['transport', 'Transport allowance'], ['otherAllowance', 'Other allowances'],
];
const deductions = [['tax', 'Tax deduction'], ['otherDeduction', 'Other deductions']];
const statusLabel = (status) => status === 'Approved' ? 'Pending payment' : status;
const utcDate = () => new Date().toISOString().slice(0, 10);

const api = (path, options) => apiRequest(`/payroll${path}`, {
  cache: 'no-store', ...options, headers: { 'X-Beltus-Payroll': '1' },
});

function moneyFormat(currency) {
  return new Intl.NumberFormat('en', { style: 'currency', currency, currencyDisplay: 'code' });
}

function formatMoney(amount, currency) {
  const formatter = moneyFormat(currency);
  return formatter.format(amount / 10 ** formatter.resolvedOptions().maximumFractionDigits);
}

function readAmount(value, currency) {
  if (!value) return 0;
  const digits = moneyFormat(currency).resolvedOptions().maximumFractionDigits;
  const [whole, fraction = ''] = String(value).split('.');
  if (!/^\d+(\.\d+)?$/.test(value) || fraction.length > digits) {
    throw new Error('Check the amounts and decimal places for the selected currency.');
  }
  const amount = Number(whole) * 10 ** digits + Number(fraction.padEnd(digits, '0'));
  if (!Number.isSafeInteger(amount) || amount > 100_000_000_000) throw new Error('An amount is outside the supported range.');
  return amount;
}

function usePayrollData(path, version = 0) {
  const [state, setState] = useState({});
  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    api(path, { signal: controller.signal }).then(
      (data) => { if (!controller.signal.aborted) setState({ path, data }); },
      (error) => { if (!controller.signal.aborted) setState({ path, error: error.message }); },
    );
    return () => controller.abort();
  }, [path, version]);
  return state.path === path ? state : { loading: Boolean(path) };
}

function useAction() {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);
  async function run(work, onSuccess) {
    setBusy(true);
    setMessage(null);
    try {
      const result = await work();
      onSuccess?.(result);
    } catch (error) {
      setMessage({ error: true, text: error.fields?.map(({ field, message }) => `${field} · ${message}`).join(' / ') || error.message });
    } finally {
      setBusy(false);
    }
  }
  return { busy, message, setMessage, run };
}

function Notice({ resource, action }) {
  const error = resource?.error || (action?.message?.error && action.message.text);
  if (error) return <p className={styles.error} role="alert">{error}</p>;
  if (resource?.loading) return <p role="status">Loading…</p>;
  if (action?.message?.text) return <p className={styles.success} role="status">{action.message.text}</p>;
  return null;
}

function Button({ children, primary, ...props }) {
  return <button type="button" className={primary ? 'crm-primary-button' : 'crm-secondary-button'} {...props}>{children}</button>;
}

function Field({ label, name, children, required = false }) {
  return <label><span>{label}</span>{children || <input name={name} type="text" inputMode="decimal" pattern="[0-9]+(\.[0-9]+)?" placeholder="0" required={required} />}</label>;
}

function PdfLinks({ path, period, action }) {
  const download = async () => {
    const blob = await api(`${path}?download=1`, { responseType: 'blob' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Beltus-Salary-Slip-${period}.pdf`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
  };
  return <div className={styles.actions}>
    <a href={`/api/v1/payroll${path}`} target="_blank" rel="noopener noreferrer">View PDF</a>
    <Button onClick={() => action.run(download)} disabled={action.busy}>Download PDF</Button>
  </div>;
}

function salaryInput(form) {
  const currency = form.get('currency');
  const amount = (name) => readAmount(form.get(name), currency);
  const lines = (fields) => fields.map(([name, label]) => ({ label, amount: amount(name) })).filter((line) => line.amount > 0);
  return { basic: amount('basic'), currency, allowances: lines(allowances), deductions: lines(deductions), method: form.get('method').trim() };
}

function SalaryForm({ people, action, onIssue }) {
  const [paid, setPaid] = useState(false);
  const [totals, setTotals] = useState(null);
  const updatePreview = (event) => {
    const form = new FormData(event.currentTarget);
    if (!form.get('currency')) return setTotals(null);
    try {
      const salary = salaryInput(form);
      const gross = salary.basic + salary.allowances.reduce((sum, line) => sum + line.amount, 0) + readAmount(form.get('bonus'), salary.currency);
      const deducted = salary.deductions.reduce((sum, line) => sum + line.amount, 0);
      setTotals({ gross, deducted, net: gross - deducted, currency: salary.currency });
    } catch {
      setTotals(null);
    }
  };
  const submit = (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    action.run(() => api('/payslips', { method: 'POST', body: {
      employee: form.get('employee'), period: form.get('period'), structure: salaryInput(form), bonus: readAmount(form.get('bonus'), form.get('currency')),
      ...(paid && { payment: { date: form.get('paymentDate'), reference: form.get('reference') } }),
    } }), onIssue);
  };
  return <form className={styles.form} onSubmit={submit} onChange={updatePreview}>
    <Field label="Employee"><select name="employee" required>
      <option value="">Select by employee name or ID</option>
      {people.map(({ id, name, employeeId }) => <option key={id} value={id}>{employeeId} · {name}</option>)}
    </select></Field>
    <Field label="Salary month"><input type="month" name="period" defaultValue={utcDate().slice(0, 7)} pattern="[0-9]{4}-(0[1-9]|1[0-2])" placeholder="YYYY-MM" required /></Field>
    <Field label="Currency"><select name="currency" defaultValue="" required>
      <option value="">Select currency</option>
      {currencies.map((currency) => <option key={currency}>{currency}</option>)}
    </select></Field>
    <Field name="basic" label="Basic salary" required />
    <details className={styles.wide}>
      <summary>Allowances, bonus and deductions</summary>
      <div className={styles.form}>
        {allowances.map(([name, label]) => <Field key={name} name={name} label={label} />)}
        <Field name="bonus" label="Bonus" />
        {deductions.map(([name, label]) => <Field key={name} name={name} label={label} />)}
      </div>
    </details>
    <Field label="Payment method"><input name="method" placeholder="e.g. Bank transfer" maxLength={80} required /></Field>
    <label className={styles.check}><input type="checkbox" checked={paid} onChange={(event) => setPaid(event.target.checked)} /><span>Payment has already been made</span></label>
    {paid && <>
      <Field label="Actual payment date"><input name="paymentDate" type="date" max={utcDate()} defaultValue={utcDate()} required /></Field>
      <Field label="Payment reference (optional)"><input name="reference" maxLength={100} /></Field>
    </>}
    {totals && <dl className={`${styles.totals} ${styles.wide}`}>
      {[['Gross salary', totals.gross], ['Deductions', totals.deducted], ['Net payable', totals.net]].map(([label, value]) =>
        <div key={label}><dt>{label}</dt><dd>{formatMoney(value, totals.currency)}</dd></div>)}
    </dl>}
    {totals?.net < 0 && <p className={`${styles.error} ${styles.wide}`} role="alert">Deductions cannot exceed gross salary.</p>}
    <div className={styles.wide}><Button primary type="submit" disabled={action.busy || totals?.net < 0}>{action.busy ? 'Generating…' : 'Generate and send salary slip'}</Button></div>
  </form>;
}

const emailMessages = {
  Pending: 'Email queued for delivery.', Sending: 'Sending the PDF by email.', Sent: 'Brevo accepted the email for delivery.',
  Unverified: 'The employee must verify their registered work email. They can download the PDF now.',
  Failed: 'Email delivery failed. The employee can still download the PDF.',
  'Needs review': 'Email delivery could not be confirmed. Check Brevo before sending it again.',
};

function IssuedSlip({ issued }) {
  const [version, setVersion] = useState(0);
  const action = useAction();
  const resource = usePayrollData(`/payslips/${issued.id}`, version);
  const item = resource.data || issued;
  const email = item.emailStatus;
  useEffect(() => {
    if (!['Pending', 'Sending'].includes(email)) return;
    const timer = window.setInterval(() => setVersion((value) => value + 1), 4000);
    return () => window.clearInterval(timer);
  }, [email]);
  return <section className={`crm-panel ${styles.panel}`} aria-label="Issued salary slip">
    <h2>Salary slip issued</h2>
    <p>{item.name} · {item.employeeId} · {item.period} · {statusLabel(item.status)}</p>
    <p role="status">{emailMessages[email] || email}</p>
    <Notice resource={resource.error ? resource : undefined} action={action} />
    <PdfLinks path={`/items/${issued.id}/payslip`} period={item.period} action={action} />
    {email === 'Failed' && <div><Button onClick={() => action.run(() => api(`/items/${issued.id}/retry-email`, { method: 'POST', body: {} }), () => setVersion((value) => value + 1))} disabled={action.busy}>Retry email</Button></div>}
  </section>;
}

export function PayrollWorkspace({ access }) {
  const [issued, setIssued] = useState(null);
  const people = usePayrollData(access?.superAdmin ? '/employees' : null);
  const action = useAction();
  return <div className={styles.workspace}>
    <div className="crm-page-heading"><div><h1>Employee Payments</h1><p>Generate and send an individual salary slip.</p></div></div>
    {!access && <p role="status">Checking access…</p>}
    {access?.unavailable && <p className={styles.error} role="alert">Payroll access could not be checked. Reload the page to try again.</p>}
    {access && !access.unavailable && !access.superAdmin && <p className={styles.error} role="alert">Only Super Admin can issue salary slips.</p>}
    {access?.superAdmin && <>
      <section className={`crm-panel ${styles.panel}`}>
        <h2>Salary payment form</h2>
        <Notice resource={people} action={action} />
        {people.data?.length > 0 && <SalaryForm people={people.data} action={action} onIssue={setIssued} />}
        {people.data?.length === 0 && <p>No active employees are available.</p>}
      </section>
      {issued && <IssuedSlip key={issued.id} issued={issued} />}
    </>}
  </div>;
}

export function MySalary() {
  const [page, setPage] = useState(1);
  const [version, setVersion] = useState(0);
  const [showCode, setShowCode] = useState(false);
  const resource = usePayrollData(`/me?page=${page}`, version);
  const action = useAction();
  const data = resource.data;
  useEffect(() => {
    const check = () => {
      if (document.visibilityState === 'visible') setVersion((value) => value + 1);
    };
    const timer = window.setInterval(check, 45_000);
    window.addEventListener('focus', check);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', check);
    };
  }, []);
  return <div className={styles.workspace}>
    <div className="crm-page-heading"><div><h1>My Salary &amp; Payslips</h1><p>View and download your salary slips.</p></div>
      <Button onClick={() => setVersion((value) => value + 1)}>Refresh</Button></div>
    <Notice resource={resource} action={action} />
    {data && <>
      {!data.emailVerified && <section className={`crm-panel ${styles.panel}`}>
        <h2>Verify your work email</h2><p>Verify {data.address} to receive salary slips by email.</p>
        <div><Button disabled={action.busy} onClick={() => action.run(() => api('/me/request-code', { method: 'POST' }), () => {
          setShowCode(true);
          action.setMessage({ text: 'Check your work inbox for the verification code.' });
        })}>Send verification code</Button></div>
        {showCode && <form className={styles.form} onSubmit={(event) => {
          event.preventDefault();
          const code = new FormData(event.currentTarget).get('code');
          action.run(() => api('/me/verify-code', { method: 'POST', body: { code } }), () => {
            setVersion((value) => value + 1);
            action.setMessage({ text: 'Work email verified.' });
          });
        }}>
          <Field label="Verification code"><input name="code" autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} required /></Field>
          <div className={styles.actions}><Button type="submit" primary disabled={action.busy}>Verify email</Button></div>
        </form>}
      </section>}
      <section className={`crm-panel ${styles.panel}`}>
        <h2>Salary slips</h2>
        {data.items.length ? <ul className={styles.slips}>{data.items.map(({ _id, period, status, snapshot }) => <li key={_id}>
          <div><strong>{period}</strong><span>{statusLabel(status)} · {formatMoney(snapshot.payable, snapshot.currency)}</span></div>
          <PdfLinks path={`/me/${_id}/payslip`} period={period} action={action} />
        </li>)}</ul> : <p>Your issued salary slips will appear here.</p>}
        {data.total > 20 && <div className={styles.actions}>
          <Button disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</Button>
          <span>Page {page} of {Math.ceil(data.total / 20)}</span>
          <Button disabled={page * 20 >= data.total} onClick={() => setPage(page + 1)}>Next</Button>
        </div>}
      </section>
    </>}
  </div>;
}
