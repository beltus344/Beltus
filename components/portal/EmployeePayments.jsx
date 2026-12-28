'use client';

import { RefreshForm, useRefreshState } from './PortalRefresh';
import PortalAlert from './PortalAlert';

import { useEffect, useRef, useState } from 'react';
import {
  BadgeIndianRupee, CalendarDays, CheckCircle2, ChevronDown, CirclePlus, Download, Eye,
  FileText, History, Landmark, Send, UserRound, Wallet, X,
} from 'lucide-react';
import { calculatePayslip, monthDays } from '@/backend/src/config/payslip-calculation.mjs';
import { apiRequest } from '@/lib/api/client';
import styles from './EmployeePayments.module.css';

const payslipCurrency = 'INR';
const leaveTypes = [
  ['sick', 'Sick leave (SL)'], ['casual', 'Casual leave (CL)'], ['lossOfPay', 'Loss of pay (LOP)'],
];
const leaveFields = [['opening', 'Opening'], ['availed', 'Availed'], ['balance', 'Balance']];
const statusLabel = (status) => status === 'Approved' ? 'Pending payment' : status;
const monthLabel = (period) => /^20\d{2}-(0[1-9]|1[0-2])$/.test(period) ? new Intl.DateTimeFormat('en-IN', {
  month: 'long', year: 'numeric', timeZone: 'UTC',
}).format(new Date(period + '-01T00:00:00Z')) : 'Select month';
const rupees = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });
const utcDate = () => new Date().toISOString().slice(0, 10);

const api = (path, options) => apiRequest(`/payroll${path}`, {
  cache: 'no-store', ...options, headers: { 'X-Beltus-Payroll': '1' },
});

function moneyFormat(currency) {
  return new Intl.NumberFormat('en', { style: 'currency', currency, currencyDisplay: 'code' });
}

function formatMoney(amount, currency) {
  if (currency === payslipCurrency) return rupees.format(amount / 100);
  const formatter = moneyFormat(currency);
  return formatter.format(amount / 10 ** formatter.resolvedOptions().maximumFractionDigits);
}

function readAmount(value, currency) {
  if (!value) return 0;
  const digits = currency === payslipCurrency ? 2 : moneyFormat(currency).resolvedOptions().maximumFractionDigits;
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
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    api(path, { signal: controller.signal }).then(
      (data) => { if (!controller.signal.aborted) setState({ path, data, retry, version }); },
      (error) => { if (!controller.signal.aborted) setState({ path, retry, version, error: error.message }); },
    );
    return () => controller.abort();
  }, [path, version, retry]);
  if (state.path !== path || state.retry !== retry) return { loading: Boolean(path) };
  if (state.version !== version) return { data: state.data, loading: true };
  return { ...state, reload: () => setRetry((value) => value + 1) };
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
  const error = action?.message?.error && action.message.text;
  if (resource?.error) return <div className={styles.error} role="alert">{resource.error}
    <Button onClick={resource.reload}>Try again</Button></div>;
  if (error) return <PortalAlert title="Salary and payslips" message={error} onDismiss={() => action?.setMessage(null)} />;
  if (resource?.loading && !resource.data) return <p role="status">Loading…</p>;
  if (action?.message?.text) return <PortalAlert title="Email verification" message={action.message.text} tone="success" onDismiss={() => action.setMessage(null)} />;
  return null;
}

function Button({ children, primary, ...props }) {
  return <button type="button" className={primary ? 'crm-primary-button' : 'crm-secondary-button'} {...props}>{children}</button>;
}

function Field({ label, name, value, onChange, children, required = false }) {
  return <label><span>{label}{(required || children?.props?.required) && <span aria-hidden="true" className={styles.required}> *</span>}</span>{children || <span className={styles.amount}>
    <span aria-hidden="true">₹</span><input name={name} value={value} onChange={onChange} type="text" inputMode="decimal"
      pattern="[0-9]+(\.[0-9]{1,2})?" placeholder="0.00" title="Enter an amount with up to two decimal places" required={required} />
  </span>}</label>;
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
    <a href={`/api/v1/payroll${path}`} target="_blank" rel="noopener noreferrer"><Eye size={15} />View PDF</a>
    <button type="button" onClick={() => action.run(download)} disabled={action.busy}><Download size={15} />Download PDF</button>
  </div>;
}

function payInputs(values) {
  const day = (name) => values[name] ? Number(values[name]) : undefined;
  const amount = (name) => values[name] ? readAmount(values[name], payslipCurrency) : undefined;
  const leave = {};
  for (const [key] of leaveTypes) {
    const row = {};
    for (const [field] of leaveFields) {
      const count = day(key + '-' + field);
      if (count != null) row[field] = count;
    }
    if (Object.keys(row).length) leave[key] = row;
  }
  return {
    basic: amount('basic') ?? 0, specialAllowance: amount('specialAllowance'),
    employeePf: amount('employeePf'), professionalTax: amount('professionalTax'),
    daysPaid: day('daysPaid'), arrearsDaysPaid: day('arrearsDaysPaid'),
    leave: Object.keys(leave).length ? leave : undefined,
  };
}

function payPreview(period, values) {
  try {
    const { basic, ...payslip } = payInputs(values);
    return calculatePayslip(period, basic, payslip);
  } catch (error) {
    return { error: error.message };
  }
}

function leaveBalance(values, key) {
  const opening = values[key + '-opening'];
  const availed = values[key + '-availed'];
  if (!opening) return '';
  return String(Math.round((Number(opening) - Number(availed || 0)) * 100) / 100);
}

function LeaveTotals({ values }) {
  const rows = leaveTypes.filter(([key]) => leaveFields.some(([field]) => values[key + '-' + field]));
  if (!rows.length) return null;
  return <table className={styles.leaveTotals} aria-label="Leave in days">
    <thead><tr><th scope="col">Leave</th>{leaveFields.map(([field, label]) => <th key={field} scope="col">{label}</th>)}</tr></thead>
    <tbody>{rows.map(([key, label]) => <tr key={key}>
      <th scope="row">{label.split(' (')[0]}</th>
      {leaveFields.map(([field]) => <td key={field}>
        {values[key + '-' + field] || (field === 'balance' && leaveBalance(values, key)) || '—'}
      </td>)}
    </tr>)}</tbody>
  </table>;
}

function DayInput({ max = 366, label, placeholder = '0', ...input }) {
  return <input {...input} aria-label={label} type="number" step="0.01" min="0" max={max} inputMode="decimal" placeholder={placeholder} />;
}

function SectionTitle({ icon: Icon, children }) {
  return <h2 className={styles.sectionTitle}><span><Icon size={18} aria-hidden="true" /></span>{children}</h2>;
}

function SalaryForm({ people, loading, action, onIssue }) {
  const [employeeId, setEmployeeId] = useRefreshState('payroll.employeeId', '');
  const [period, setPeriod] = useRefreshState('payroll.period', () => utcDate().slice(0, 7));
  const [paid, setPaid] = useRefreshState('payroll.paid', false);
  const [inputs, setValues] = useRefreshState('payroll.values', {});
  const [attendanceData, setAttendanceData] = useState(null);
  const [revision, setRevision] = useState(0);
  const person = people.find(({ id }) => id === employeeId);
  const daysInMonth = monthDays(period);
  const path = person && daysInMonth ? '/attendance/' + employeeId + '?period=' + period : '';
  const version = path + ':' + revision;
  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    api(path, { signal: controller.signal })
      .then((result) => { if (!controller.signal.aborted) setAttendanceData({ ...result, version }); })
      .catch(() => { if (!controller.signal.aborted) setAttendanceData({ failed: true, version }); });
    return () => controller.abort();
  }, [path, version]);
  const report = path && attendanceData?.version === version ? attendanceData : null;
  const pending = Boolean(path && (!report || report.failed));
  const values = { ...inputs };
  if (report?.enabled) {
    for (const [key, count] of [['sick', report.sick], ['casual', report.casual], ['lossOfPay', report.loss]]) {
      if (count) values[key + '-availed'] ??= String(count);
    }
    values.daysPaid ??= String(Math.max(0, daysInMonth - report.beforeJoining - Number(values['lossOfPay-availed'] || 0)));
  }
  const totals = payPreview(period, values);
  const { attendance, error } = totals;
  const updatePay = (event) => {
    const { name, value } = event.target;
    setValues((previous) => {
      const next = { ...previous, [name]: value };
      // Editing loss of pay returns the day count to automatic mode, including across month changes.
      if (name === 'lossOfPay-availed') delete next.daysPaid;
      return next;
    });
  };
  const autoPaid = values['lossOfPay-availed'] && attendance && !attendance.error ? String(attendance.paid) : '';
  const payField = (name) => ({ name, value: values[name] ?? (name === 'daysPaid' ? autoPaid : ''), onChange: updatePay });
  const submit = (event) => {
    event.preventDefault();
    if (pending || action.busy || !person || error || totals.net < 0) return;
    const element = event.currentTarget;
    const form = new FormData(element);
    action.run(() => {
      const get = (name) => String(form.get(name) || '').trim();
      const { basic, ...components } = payInputs(values);
      const identity = Object.fromEntries(['slipNumber', 'designation', 'pfNumber', 'uan', 'esicNumber', 'pan', 'bankName', 'bankAccount'].map((field) => [field, get(field)]));
      return api('/payslips', { method: 'POST', body: {
        employee: employeeId, period,
        structure: { basic, currency: payslipCurrency, allowances: [], deductions: [], method: get('method') },
        payslip: { ...identity, ...components },
        ...(paid && { payment: { date: get('paymentDate'), reference: get('reference') } }),
      } });
    }, (issued) => {
      element.reset();
      setEmployeeId('');
      setPaid(false);
      setValues({});
      onIssue(issued);
    });
  };

  const available = people.length > 0;
  const employeePrompt = loading ? 'Loading employees…' : available ? 'Select by name or employee ID' : 'No eligible employees';
  const totalLabel = (key) => !error ? rupees.format(totals[key] / 100) : '—';

  return <RefreshForm draftKey="payroll" onSubmit={submit} autoComplete="off">
    <fieldset className={styles.builder} disabled={action.busy}>
      <div className={styles.stack}>
        <section className={styles.panel}>
          <SectionTitle icon={UserRound}>Employee &amp; pay period</SectionTitle>
          <div className={styles.form}>
            <Field label="Employee">
              <select name="employee" value={employeeId} disabled={!available} required onChange={(event) => {
                setEmployeeId(event.target.value);
                setPaid(false);
                setValues({});
              }}>
                <option value="">{employeePrompt}</option>
                {people.map(({ id, name, employeeId }) => <option key={id} value={id}>{name} · {employeeId}</option>)}
              </select>
            </Field>
            <Field label="Salary month">
              <input type="month" name="period" value={period} onChange={(event) => {
                setPeriod(event.target.value);
                setValues((previous) => Object.fromEntries(Object.entries(previous).filter(([key]) =>
                  !key.includes('-') && !['daysPaid', 'arrearsDaysPaid'].includes(key))));
              }}
                min="2000-01" max="2099-12" pattern="20[0-9]{2}-(0[1-9]|1[0-2])" placeholder="YYYY-MM" required />
            </Field>
            <Field key={'designation-' + employeeId} label="Designation">
              <input name="designation" defaultValue={person?.designation ?? ''} maxLength={100} placeholder="Employee designation" />
            </Field>
            <Field key={'number-' + employeeId} label="Payslip number">
              <input name="slipNumber" maxLength={48} placeholder="Auto-generated" />
            </Field>
          </div>
          <details className={styles.bank} key={employeeId} onInvalidCapture={(event) => { event.currentTarget.open = true; }}>
            <summary><Landmark size={16} aria-hidden="true" /> Bank &amp; statutory details <small>Optional</small><ChevronDown size={16} /></summary>
            <p>Only the last four characters of the PAN and account number appear on the payslip.</p>
            <div className={styles.form}>
              <Field label="Bank name"><input name="bankName" maxLength={60} /></Field>
              <Field label="Bank account number"><input name="bankAccount" inputMode="numeric" pattern="[0-9]{4,30}" maxLength={30} autoComplete="off" /></Field>
              <Field label="PAN"><input name="pan" maxLength={10} pattern="[A-Za-z]{5}[0-9]{4}[A-Za-z]" autoCapitalize="characters" autoComplete="off" /></Field>
              <Field label="PF number"><input name="pfNumber" maxLength={40} /></Field>
              <Field label="UAN"><input name="uan" inputMode="numeric" maxLength={20} /></Field>
              <Field label="ESIC number"><input name="esicNumber" inputMode="numeric" maxLength={24} /></Field>
            </div>
          </details>
        </section>

        <section className={styles.panel} key={'salary-' + employeeId}>
          <SectionTitle icon={BadgeIndianRupee}>Earnings &amp; deductions</SectionTitle>
          <div className={styles.form}>
            <Field {...payField('basic')} label="Monthly basic salary" required />
            <Field {...payField('specialAllowance')} label="Monthly special allowance" />
            <Field {...payField('employeePf')} label="Employee PF contribution" />
            <Field {...payField('professionalTax')} label="Professional tax" />
          </div>
        </section>

        <section className={styles.panel} key={'attendance-' + employeeId}>
          <SectionTitle icon={CalendarDays}>Attendance &amp; leave</SectionTitle>
          {pending && <p className={styles.dayNote} role="status">{report?.failed ? 'Attendance unavailable. Retry before issuing.' : 'Loading attendance…'}
            {report?.failed && <button type="button" onClick={() => setRevision((v) => v + 1)}>Retry</button>}</p>}
          {report?.enabled && <div className={styles.attendanceNote}>
            <strong>Synced from attendance · {monthLabel(period)}</strong>
            <p>{report.holidays} holidays · {report.weekly} weekly offs · {report.absent} absences {report.deductAbsence ? 'deducted' : 'for review'} · {report.beforeJoining} days before joining</p>
            <p>Review or override the suggested days before issuing.</p>
            <button type="button" onClick={() => {
              setValues((previous) => Object.fromEntries(Object.entries(previous).filter(([key]) => !key.includes('-') && key !== 'daysPaid')));
              setRevision((value) => value + 1);
            }}>Reset to attendance</button>
          </div>}
          <div className={styles.days}>
            <Field label="Days in month"><input name="daysInMonth" value={daysInMonth || ''} readOnly /></Field>
            <Field label="Days paid"><DayInput {...payField('daysPaid')}
              max={attendance?.maxPaid ?? daysInMonth} placeholder={String(attendance?.maxPaid ?? daysInMonth)} /></Field>
            <Field label="Arrears days paid"><DayInput {...payField('arrearsDaysPaid')} /></Field>
          </div>
          <p className={styles.dayNote}>Enter loss of pay to update <strong>Days paid</strong> automatically. Otherwise, a blank entry pays the full month.
            Arrears add paid days.
            Sick and casual leave are paid. PF and professional tax stay fixed.</p>
          <table className={styles.leave}>
            <thead><tr><th scope="col">Leave type</th>{leaveFields.map(([field, title]) => <th key={field} scope="col">{title}</th>)}</tr></thead>
            <tbody>{leaveTypes.map(([key, label]) => <tr key={key}>
              <th scope="row">{label}</th>
              {leaveFields.map(([field, title]) => <td key={field}>
                <DayInput {...payField(key + '-' + field)} label={label + ' ' + title}
                  max={key === 'lossOfPay' && field === 'availed' ? daysInMonth : 366}
                  placeholder={field === 'balance' ? leaveBalance(values, key) || '0' : '0'} />
              </td>)}
            </tr>)}</tbody>
          </table>
        </section>
      </div>

      <aside className={styles.summary} aria-label="Payment summary">
        <section className={styles.totals}>
          <div className={styles.summaryTitle}><Wallet size={19} /><h2>Pay summary</h2></div>
          <p>{monthLabel(period)}</p>
          <strong>{person?.name || 'Select an employee'}</strong>
          {person && <small>{person.employeeId}</small>}
          <LeaveTotals values={values} />
          <dl>
            {attendance && !error && <>
              <div><dt>Payable days</dt><dd>{attendance.payableDays} / {daysInMonth}</dd></div>
              {(attendance.paid !== daysInMonth || attendance.arrears > 0) && <>
                <div><dt>Monthly earnings</dt><dd>{totalLabel('monthlyGross')}</dd></div>
                {attendance.paid !== daysInMonth && <div><dt>Unpaid days ({attendance.unpaidDays})</dt><dd>− {totalLabel('unpaidAmount')}</dd></div>}
                {attendance.arrears > 0 && <div><dt>Arrears ({attendance.arrears} {attendance.arrears === 1 ? 'day' : 'days'})</dt><dd>+ {totalLabel('arrearsAmount')}</dd></div>}
              </>}
            </>}
            <div><dt>Gross earnings</dt><dd>{totalLabel('gross')}</dd></div>
            <div><dt>Total deductions</dt><dd>{totalLabel('deducted')}</dd></div>
            <div aria-live="polite"><dt>Net pay</dt><dd>{totalLabel('net')}</dd></div>
          </dl>
        </section>
        <div className={styles.payment} key={employeeId}>
          <Field label="Pay mode"><input name="method" placeholder="e.g. Bank transfer" maxLength={80} required /></Field>
          <label className={styles.check}><input type="checkbox" checked={paid} onChange={(event) => setPaid(event.target.checked)} />
            <span>Payment already made</span></label>
          {paid && <>
            <Field label="Payment date"><input name="paymentDate" type="date" max={utcDate()} defaultValue={utcDate()} required /></Field>
            <Field label="Reference (optional)"><input name="reference" maxLength={100} /></Field>
          </>}
          {error && <p className={styles.error} role="alert">{error}</p>}
          {totals?.net < 0 && <p className={styles.error} role="alert">Deductions cannot exceed gross salary.</p>}
          <button className={styles.send} type="submit" disabled={pending || !available || action.busy || Boolean(error) || totals.net < 0}>
            <Send size={16} />{action.busy ? 'Generating…' : 'Generate & send payslip'}
          </button>
          <p>Publishes the PDF in the employee portal and sends it to the verified work email.</p>
        </div>
      </aside>
    </fieldset>
  </RefreshForm>;
}

const emailMessages = {
  Pending: 'Email queued for delivery.', Sending: 'Sending the PDF by email.', Sent: 'Brevo accepted the email for delivery.',
  Unverified: 'The employee must verify their registered work email. They can download the PDF now.',
  Failed: 'Email delivery failed. The employee can still download the PDF.',
  'Needs review': 'Email delivery could not be confirmed. Check Brevo before sending it again.',
};

function IssuedSlip({ issued, onClose }) {
  const [version, setVersion] = useState(0);
  const action = useAction();
  const banner = useRef(null);
  const resource = usePayrollData(version ? '/payslips/' + issued.id : null, version);
  const item = resource.data || issued;
  const email = item.emailStatus;
  useEffect(() => { banner.current?.focus(); }, []);
  useEffect(() => {
    if (resource.loading || resource.error || !['Pending', 'Sending'].includes(email)) return;
    const timer = window.setTimeout(() => setVersion((value) => value + 1), 4000);
    return () => window.clearTimeout(timer);
  }, [email, resource.loading, resource.error, version]);
  return <section ref={banner} tabIndex={-1} className={styles.issued} aria-label="Issued salary slip">
    <div>
      <h2><CheckCircle2 size={18} /> Salary slip issued</h2>
      <p>{item.name} · {item.employeeId} · {monthLabel(item.period)} · {statusLabel(item.status)}</p>
      <p role="status">{emailMessages[email] || email}</p>
    </div>
    <button type="button" className={styles.close} aria-label="Dismiss issued payslip" onClick={onClose}><X size={17} /></button>
    <Notice resource={resource.error ? resource : undefined} action={action} />
    <PdfLinks path={'/items/' + issued.id + '/payslip'} period={item.period} action={action} />
    {email === 'Failed' && <Button onClick={() => action.run(() => api('/items/' + issued.id + '/retry-email', { method: 'POST', body: {} }), () => setVersion((value) => value + 1))} disabled={action.busy || resource.loading}>Retry email</Button>}
  </section>;
}

function SalaryHistory({ resource, page, setPage }) {
  const action = useAction();
  const { items, total } = resource.data || {};
  return <section className={styles.panel}>
    <SectionTitle icon={History}>Issued payslips</SectionTitle>
    <Notice resource={resource} action={action} />
    {items && (items.length ? <ul className={styles.slips}>
      {items.map(({ _id, period, status, snapshot }) => <li key={_id}>
        <div><strong>{snapshot.name}</strong><span>{snapshot.employeeId} · {monthLabel(period)}</span></div>
        <div className={styles.historyPay}>
          <strong>{formatMoney(snapshot.payable, snapshot.currency)}</strong>
          <span data-paid={status === 'Paid'}>{statusLabel(status)}</span>
        </div>
        <PdfLinks path={'/items/' + _id + '/payslip'} period={period} action={action} />
      </li>)}
    </ul> : <div className={styles.empty}><FileText size={28} /><p>No payslips have been issued yet.</p></div>)}
    {total > 20 && <div className={styles.actions}>
      <button type="button" disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</button>
      <span>Page {page} of {Math.ceil(total / 20)}</span>
      <button type="button" disabled={page * 20 >= total} onClick={() => setPage(page + 1)}>Next</button>
    </div>}
  </section>;
}

export function PayrollWorkspace({ canIssue, excludeUser }) {
  const [issued, setIssued] = useState(null);
  const [showHistory, setShowHistory] = useRefreshState('payroll.showHistory', false);
  const [page, setPage] = useRefreshState('salary.page', 1);
  const [version, setVersion] = useState(0);
  const people = usePayrollData(canIssue ? '/employees' : null);
  const history = usePayrollData('/payslips?page=' + page + '&limit=20', version);
  const eligible = people.data?.filter((person) => person.id !== excludeUser) || [];
  const action = useAction();
  function onIssue(item) {
    setIssued(item);
    setPage(1);
    setVersion((value) => value + 1);
  }

  return <div className={styles.workspace}>
    <header className={styles.header}>
      <div>
        <h1>Employee Payments</h1>
        <p>{canIssue ? 'Prepare a monthly payslip or review past payments.' : 'Review and download issued payslips.'}</p>
      </div>
      {canIssue && <div className={styles.switcher} role="group" aria-label="Employee payments view">
        <button type="button" aria-pressed={!showHistory} onClick={() => setShowHistory(false)}><CirclePlus size={16} />Create payslip</button>
        <button type="button" aria-pressed={showHistory} onClick={() => setShowHistory(true)}><History size={16} />History
          {history.data && <span>{history.data.total}</span>}
        </button>
      </div>}
    </header>
    {issued && <IssuedSlip key={issued.id} issued={issued} onClose={() => setIssued(null)} />}
    <Notice action={action} />
    {canIssue && <div hidden={showHistory}>
      {people.error && <Notice resource={people} />}
      <SalaryForm people={eligible} loading={people.loading} action={action} onIssue={onIssue} />
    </div>}
    {(!canIssue || showHistory) && <SalaryHistory resource={history} page={page} setPage={setPage} />}
  </div>;
}

export function MySalary() {
  const [page, setPage] = useRefreshState('salary.page', 1);
  const [version, setVersion] = useState(0);
  const [showCode, setShowCode] = useRefreshState('payroll.showCode', false);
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
      {!data.emailVerified && <section className={styles.panel}>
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
      <section className={styles.panel}>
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
