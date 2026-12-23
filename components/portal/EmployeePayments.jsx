'use client';

import PortalAlert from './PortalAlert';

import { Fragment, useEffect, useState } from 'react';
import { apiRequest } from '@/lib/api/client';
import styles from './EmployeePayments.module.css';

const payslipCurrency = 'INR';
const leaveTypes = [
  ['sick', 'Sick leave (SL)'], ['casual', 'Casual leave (CL)'], ['lossOfPay', 'Loss of pay (LOP)'],
];
const leaveFields = [['opening', 'Entitled / Opening'], ['availed', 'Availed'], ['balance', 'Balance']];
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
  if (error) return <PortalAlert title="Salary and payslips" message={error} onDismiss={() => action?.setMessage(null)} />;
  if (resource?.loading) return <p role="status">Loading…</p>;
  if (action?.message?.text) return <PortalAlert title="Email verification" message={action.message.text} tone="success" onDismiss={() => action.setMessage(null)} />;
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

function payslipAmounts(form) {
  const amount = (name) => readAmount(form.get(name), payslipCurrency);
  return {
    basic: amount('basic'), specialAllowance: amount('specialAllowance'),
    employeePf: amount('employeePf'), professionalTax: amount('professionalTax'),
  };
}

function DayInput({ name, max = 366, required = false }) {
  return <input name={name} type="number" step="0.01" min="0" max={max} inputMode="decimal" placeholder="0" required={required} />;
}

function SalaryForm({ people, action, onIssue }) {
  const [employeeId, setEmployeeId] = useState('');
  const [period, setPeriod] = useState(() => utcDate().slice(0, 7));
  const [paid, setPaid] = useState(false);
  const [totals, setTotals] = useState(null);
  const person = people.find(({ id }) => id === employeeId);
  const [year, month] = period.split('-').map(Number);
  const daysInMonth = year && month ? new Date(Date.UTC(year, month, 0)).getUTCDate() : null;
  const updatePreview = (event) => {
    try {
      const amounts = payslipAmounts(new FormData(event.currentTarget));
      const gross = amounts.basic + amounts.specialAllowance;
      const deducted = amounts.employeePf + amounts.professionalTax;
      setTotals({ gross, deducted, net: gross - deducted });
    } catch {
      setTotals(null);
    }
  };
  const submit = (event) => {
    event.preventDefault();
    const element = event.currentTarget;
    const form = new FormData(element);
    action.run(() => {
      const get = (name) => String(form.get(name) || '').trim();
      const { basic, ...components } = payslipAmounts(form);
      const identity = Object.fromEntries(['slipNumber', 'designation', 'pfNumber', 'uan', 'esicNumber', 'pan', 'bankName', 'bankAccount'].map((field) => [field, get(field)]));
      const leave = Object.fromEntries(leaveTypes.map(([key]) => [
        key, Object.fromEntries(leaveFields.map(([field]) => [field, Number(get(`${key}-${field}`))])),
      ]));
      return api('/payslips', { method: 'POST', body: {
        employee: employeeId, period,
        structure: { basic, currency: payslipCurrency, allowances: [], deductions: [], method: get('method') },
        payslip: { ...identity, ...components, leave, daysPaid: Number(get('daysPaid')), arrearsDaysPaid: Number(get('arrearsDaysPaid')) },
        ...(paid && { payment: { date: get('paymentDate'), reference: get('reference') } }),
      } });
    }, (issued) => {
      element.reset();
      setEmployeeId('');
      setPaid(false);
      setTotals(null);
      onIssue(issued);
    });
  };

  return <form className={styles.form} onSubmit={submit} onChange={updatePreview}>
    <Field label="Employee"><select name="employee" value={employeeId} onChange={(event) => {
      setEmployeeId(event.target.value);
      setPaid(false);
      setTotals(null);
    }} required>
      <option value="">Select by employee name or ID</option>
      {people.map(({ id, name, employeeId }) => <option key={id} value={id}>{employeeId} · {name}</option>)}
    </select></Field>
    <Field label="Salary month"><input type="month" name="period" value={period} onChange={(event) => setPeriod(event.target.value)}
      pattern="[0-9]{4}-(0[1-9]|1[0-2])" placeholder="YYYY-MM" required /></Field>

    <Fragment key={employeeId}>
      <Field label="Pay slip number"><input name="slipNumber" maxLength={48} placeholder="Leave blank to generate automatically" /></Field>
      <Field label="Designation (optional)"><input name="designation" defaultValue={person?.designation ?? ''} maxLength={100} /></Field>

      <fieldset className={`${styles.wide} ${styles.group}`}>
        <legend>Employee and bank details (optional)</legend>
        <p>PAN and bank account numbers appear with only their last four characters visible.</p>
        <div className={styles.form}>
          <Field label="PF number"><input name="pfNumber" maxLength={40} /></Field>
          <Field label="UAN"><input name="uan" inputMode="numeric" maxLength={20} /></Field>
          <Field label="ESIC number"><input name="esicNumber" inputMode="numeric" maxLength={24} /></Field>
          <Field label="PAN"><input name="pan" maxLength={10} pattern="[A-Za-z]{5}[0-9]{4}[A-Za-z]" autoCapitalize="characters" autoComplete="off" /></Field>
          <Field label="Bank name"><input name="bankName" maxLength={60} /></Field>
          <Field label="Bank account number"><input name="bankAccount" inputMode="numeric" pattern="[0-9]{4,30}" maxLength={30} autoComplete="off" /></Field>
        </div>
      </fieldset>

      <fieldset className={`${styles.wide} ${styles.group}`}>
        <legend>Attendance and leave</legend>
        <div className={styles.form}>
          <Field label="Total days in month"><input name="daysInMonth" value={daysInMonth || ''} readOnly /></Field>
          <Field label="Days paid"><DayInput name="daysPaid" max={daysInMonth || 31} required /></Field>
          <Field label="Arrears days paid"><DayInput name="arrearsDaysPaid" /></Field>
        </div>
        {leaveTypes.map(([key, label]) => <fieldset className={styles.leave} key={key}>
          <legend>{label}</legend>
          {leaveFields.map(([field, title]) => <Field key={field} label={title}><DayInput name={`${key}-${field}`} /></Field>)}
        </fieldset>)}
      </fieldset>

      <fieldset className={`${styles.wide} ${styles.group}`}>
        <legend>Earnings and deductions (INR)</legend>
        <div className={styles.form}>
          <Field name="basic" label="Basic salary" required />
          <Field name="specialAllowance" label="Special allowance" />
          <Field name="employeePf" label="PF – employee contribution" />
          <Field name="professionalTax" label="Professional tax" />
        </div>
      </fieldset>

      <Field label="Pay mode"><input name="method" placeholder="e.g. Bank transfer" maxLength={80} required /></Field>
      <label className={styles.check}><input type="checkbox" checked={paid} onChange={(event) => setPaid(event.target.checked)} /><span>Payment has already been made</span></label>
      {paid && <>
        <Field label="Actual payment date"><input name="paymentDate" type="date" max={utcDate()} defaultValue={utcDate()} required /></Field>
        <Field label="Payment reference (optional)"><input name="reference" maxLength={100} /></Field>
      </>}
    </Fragment>
    {totals && <dl className={`${styles.totals} ${styles.wide}`}>
      {[['Gross earnings', totals.gross], ['Total deductions', totals.deducted], ['Net pay', totals.net]].map(([label, value]) =>
        <div key={label}><dt>{label}</dt><dd>{formatMoney(value, payslipCurrency)}</dd></div>)}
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

function SalaryHistory({ issued }) {
  const [page, setPage] = useState(1);
  const resource = usePayrollData(`/payslips?page=${page}&limit=20`, issued);
  const action = useAction();
  const { items, total } = resource.data || {};
  return <section className={`crm-panel ${styles.panel}`}>
    <h2>Issued salary slips</h2>
    <Notice resource={resource} action={action} />
    {items && (items.length ? <ul className={styles.slips}>{items.map(({ _id, period, status, snapshot }) => <li key={_id}>
      <div><strong>{snapshot.name} · {snapshot.employeeId}</strong><span>{period} · {statusLabel(status)} · {formatMoney(snapshot.payable, snapshot.currency)}</span></div>
      <PdfLinks path={`/items/${_id}/payslip`} period={period} action={action} />
    </li>)}</ul> : <p>No salary slips have been issued yet.</p>)}
    {total > 20 && <div className={styles.actions}>
      <Button disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</Button>
      <span>Page {page} of {Math.ceil(total / 20)}</span>
      <Button disabled={page * 20 >= total} onClick={() => setPage(page + 1)}>Next</Button>
    </div>}
  </section>;
}

export function PayrollWorkspace({ access, userId }) {
  const [issued, setIssued] = useState(null);
  const canIssue = access?.superAdmin || access?.page === 'manage';
  const people = usePayrollData(canIssue ? '/employees' : null);
  const eligible = people.data?.filter((person) => access.superAdmin || person.id !== userId);
  const action = useAction();
  return <div className={styles.workspace}>
    <div className="crm-page-heading"><div><h1>Employee Payments</h1><p>{canIssue ? 'Generate and send an individual salary slip.' : 'Review issued salary slips.'}</p></div></div>
    {!access && <p role="status">Checking access…</p>}
    {access?.unavailable && <PortalAlert title="Payroll unavailable" message="Payroll access could not be checked. Reload the page to try again." onRetry={() => window.location.reload()} />}
    {access && !access.unavailable && !access.superAdmin && !access.page && <PortalAlert tone="warning" title="Payroll access restricted" message="Contact an administrator to request payroll access." />}
    {canIssue && <>
      <section className={`crm-panel ${styles.panel}`}>
        <h2>Salary payment form</h2>
        <Notice resource={people} action={action} />
        {eligible?.length > 0 && <SalaryForm people={eligible} action={action} onIssue={setIssued} />}
        {eligible?.length === 0 && <p>No active employees are available.</p>}
      </section>
      {issued && <IssuedSlip key={issued.id} issued={issued} />}
    </>}
    {(canIssue || access?.page === 'view') && <SalaryHistory issued={issued} />}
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
