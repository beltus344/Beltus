'use client';

import { RefreshForm, useRefreshState } from './PortalRefresh';
import PortalAlert, { usePortalConfirm } from './PortalAlert';

import { useEffect, useState } from 'react';
import { ChevronDown, ListFilter, RefreshCw } from 'lucide-react';
import { apiRequest } from '@/lib/api/client';
import { AttendanceCalendar, AttendanceLocationAddress, AttendancePhoto, AttendanceStats, attendanceError, formatMinutes, formatTime } from './EmployeeAttendance';

const base = (process.env.NEXT_PUBLIC_CRM_API_URL || '/api/v1').replace(/\/$/, '');
const statuses = ['Present', 'Late', 'Absent', 'On Leave', 'Holiday', 'Pending Checkout', 'Missing Checkout', 'Early Departure', 'Below Minimum'];
const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const tabs = ['Records', 'Requests', 'Audit log', 'Settings'];
const emptyFilters = { from: '', to: '', employee: '', search: '', status: '', page: 1 };
const dateIn = (zone) => new Intl.DateTimeFormat('sv-SE', { timeZone: zone }).format(new Date());
const paramsFor = (filters) => new URLSearchParams(Object.entries(filters).filter(([, value]) => value !== ''));
const post = (path, body, method = 'POST') => apiRequest(`/attendance/admin/${path}`, { method, body: JSON.stringify(body) });

function Point({ point, recordId, action, enabled, onMap }) {
  return point ? <>
    <AttendanceLocationAddress key={`${recordId}:${point.capturedAt}`} point={point} recordId={recordId} action={action} scope="admin" enabled={enabled} />
    <button type="button" className="attendance-location" onClick={() => onMap(point)}>
      {point.latitude.toFixed(5)}, {point.longitude.toFixed(5)} <small>±{Math.ceil(point.accuracy)} m · Map</small>
    </button>
  </> : null;
}

function AttendanceMap({ point, close }) {
  const [loadMap, setLoadMap] = useState(false);
  const { latitude, longitude } = point;
  const bbox = [longitude - .006, latitude - .004, longitude + .006, latitude + .004].map((number, index) =>
    Math.max(index % 2 ? -85 : -180, Math.min(index % 2 ? 85 : 180, number))).join(',');
  const marker = encodeURIComponent(`${latitude},${longitude}`);
  return <section className="crm-panel attendance-panel">
    <div className="attendance-toolbar"><h2>Recorded location</h2><button type="button" className="crm-secondary-button" onClick={close}>Close map</button></div>
    {point.address && <AttendanceLocationAddress point={point} />}
    <p>{latitude.toFixed(6)}, {longitude.toFixed(6)} · Accuracy ±{Math.ceil(point.accuracy)} m</p>
    <div className="attendance-actions">
      {Math.abs(latitude) < 84.99 && !loadMap && <button type="button" className="crm-secondary-button" onClick={() => setLoadMap(true)}>Load OpenStreetMap</button>}
      <a className="crm-secondary-button" href={`https://www.openstreetmap.org/?mlat=${latitude}&mlon=${longitude}#map=16/${latitude}/${longitude}`}
        target="_blank" rel="noreferrer">Open in OpenStreetMap</a>
    </div>
    {loadMap && <iframe className="attendance-map" referrerPolicy="no-referrer" title="Recorded attendance location"
      src={`https://www.openstreetmap.org/export/embed.html?layer=mapnik&bbox=${encodeURIComponent(bbox)}&marker=${marker}`} />}
  </section>;
}

async function exportExcel(query) {
  const { values, filename } = await apiRequest('/attendance/admin/export?' + paramsFor({ ...query, format: 'excel' }));
  const { default: PizZip } = await import('pizzip');
  const zip = new PizZip();
  const escape = (value) => String(value ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '')
    .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  const sheet = values.map((row) => '<row>' + row.map((value) => typeof value === 'number'
    ? `<c><v>${value}</v></c>`
    : `<c t="inlineStr"><is><t xml:space="preserve">${escape(value)}</t></is></c>`).join('') + '</row>').join('');
  zip.file('[Content_Types].xml', '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>');
  zip.file('_rels/.rels', '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>');
  zip.file('xl/workbook.xml', '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Attendance" sheetId="1" r:id="rId1"/></sheets></workbook>');
  zip.file('xl/_rels/workbook.xml.rels', '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>');
  zip.file('xl/worksheets/sheet1.xml', `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${sheet}</sheetData></worksheet>`);
  const href = URL.createObjectURL(zip.generate({ type: 'blob', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  const link = document.createElement('a');
  link.href = href;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(href), 3000);
}

function RecordTable({ rows, timezone, onCorrect, onDelete, onMap, addressLookupEnabled, canDelete, busy, delegateId }) {
  if (!rows.length) return <p>No attendance results match these filters.</p>;
  return <div className="attendance-table-wrap">
    <table className="crm-table attendance-table">
      <thead><tr>{['Employee', 'Date & hours', 'Login & location', 'Logout & location', 'Status', 'Actions'].map((label) => <th scope="col" key={label}>{label}</th>)}</tr></thead>
      <tbody>{rows.map((row) => {
        const { record } = row;
        const tz = record?.timezone || timezone;
        return <tr key={`${row.userId}:${row.date}`}>
          <td><div className="attendance-identity">
            <AttendancePhoto key={record?.id} record={record} scope="admin" name={row.name} />
            <div><strong>{row.name}</strong><small>{row.employeeId} · {row.department}</small><small>{row.email}</small></div>
          </div></td>
          <td data-label="Date & hours"><strong>{row.date}</strong><small>{formatMinutes(record?.workingDurationMinutes)}</small></td>
          <td data-label="Login & location"><strong>{formatTime(record?.checkInAt, tz)}</strong>
            <Point point={record?.checkInLocation} recordId={record?.id} action="check-in" enabled={addressLookupEnabled} onMap={onMap} /></td>
          <td data-label="Logout & location"><strong>{formatTime(record?.checkOutAt, tz)}</strong>
            <Point point={record?.checkOutLocation} recordId={record?.id} action="check-out" enabled={addressLookupEnabled} onMap={onMap} /></td>
          <td data-label="Status"><span className="attendance-status" data-status={row.status}>{row.status}</span>
            {record?.late && row.status !== 'Late' && <small>Late arrival</small>}{record?.missingCheckout && <small>Missing check-out</small>}
            {record?.early && <small>Early departure</small>}{record?.belowMinimum && <small>Below minimum hours</small>}</td>
          <td>{onCorrect && row.userId !== delegateId ? <details className="attendance-row-actions" name="attendance-row-actions">
            <summary className="crm-secondary-button" aria-label={`Actions for ${row.name} on ${row.date}`}>Actions <ChevronDown size={14} aria-hidden="true" /></summary>
            <div>
              <button type="button" disabled={busy} onClick={(event) => {
                event.currentTarget.closest('details').open = false;
                onCorrect(row);
              }}>Correct</button>
              {canDelete && record && <button type="button" className="attendance-delete-action" disabled={busy} onClick={(event) => {
                event.currentTarget.closest('details').open = false;
                onDelete(row);
              }}>Delete</button>}
            </div>
          </details> : <span>View only</span>}</td>
        </tr>;
      })}</tbody>
    </table>
  </div>;
}

function CorrectionForm({ row, busy, onSave, onClose }) {
  const [reject, setReject] = useRefreshState('attendance.reject', false);
  const isLeave = row.kind === 'leave';
  const dateTime = (value) => value?.slice(0, 16) || '';
  return <section className="crm-panel attendance-panel" aria-label="Attendance correction">
    <div className="attendance-toolbar"><h2>{row._id ? 'Review request' : 'Correct attendance'}</h2>
      <button type="button" className="crm-secondary-button" onClick={onClose} disabled={busy}>Close</button></div>
    <div className="attendance-identity">
      <AttendancePhoto record={row.record} scope="admin" name={row.name} />
      <p>{row.name} · {row.date}{row.kind ? ` · ${row.kind}` : ''}</p>
    </div>
    {row.reason && <p>Employee reason: {row.reason}</p>}
    <RefreshForm draftKey="attendance.correction" className="attendance-form" onSubmit={(event) => {
      event.preventDefault();
      const values = new FormData(event.currentTarget);
      const iso = (name) => values.get(name) ? new Date(`${values.get(name)}Z`).toISOString() : undefined;
      onSave({ userId: row.userId, date: row.date, exceptionId: row._id, reject, reason: values.get('reason'),
        checkInAt: iso('checkInAt'), checkOutAt: iso('checkOutAt') });
    }}>
      {row._id && <label>Decision<select value={reject ? 'reject' : 'approve'} onChange={(event) => setReject(event.target.value === 'reject')}>
        <option value="approve">Approve</option><option value="reject">Reject</option>
      </select></label>}
      {!reject && !isLeave && <>
        <label>Check-in (UTC)<input name="checkInAt" type="datetime-local" required defaultValue={dateTime(row.record?.checkInAt)} /></label>
        <label>Check-out (UTC)<input name="checkOutAt" type="datetime-local" required={row.kind === 'check-out'} defaultValue={dateTime(row.record?.checkOutAt)} /></label>
      </>}
      <label className="attendance-wide">Reason<textarea name="reason" required minLength={3} maxLength={300} rows={2} /></label>
      <div className="attendance-wide"><button type="submit" className="crm-primary-button" disabled={busy}>{busy ? 'Saving…' : 'Save decision'}</button></div>
    </RefreshForm>
  </section>;
}

function PolicyForm({ policy, onSave, busy }) {
  return <RefreshForm draftKey="attendance.settings" className="crm-panel attendance-panel attendance-form" onSubmit={(event) => {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const int = (key) => Number(fields.get(key));
    onSave({
      timezone: fields.get('timezone').trim(), start: fields.get('start'), end: fields.get('end'),
      graceMinutes: int('graceMinutes'), breakMinutes: int('breakMinutes'), minimumMinutes: int('minimumMinutes'),
      workingDays: fields.getAll('workingDays').map(Number), holidays: fields.get('holidays').split(/\s*,\s*|\s*\n\s*/).map((date) => date.trim()).filter(Boolean),
      exceptionsEnabled: fields.has('exceptionsEnabled'), locationRetentionDays: int('locationRetentionDays'),
    });
  }}>
    <h2 className="attendance-wide">Attendance settings</h2>
    <label>Business timezone<input required name="timezone" defaultValue={policy.timezone} maxLength={80} /></label>
    <label>Work starts<input required name="start" type="time" defaultValue={policy.start} /></label>
    <label>Work ends<input required name="end" type="time" defaultValue={policy.end} /></label>
    <label>Late arrival grace (minutes)<input required name="graceMinutes" type="number" min="0" max="180" defaultValue={policy.graceMinutes} /></label>
    <label>Break (minutes)<input required name="breakMinutes" type="number" min="0" max="480" defaultValue={policy.breakMinutes} /></label>
    <label>Minimum working minutes<input required name="minimumMinutes" type="number" min="0" max="1440" defaultValue={policy.minimumMinutes} /></label>
    <label>Location retention for new records (days)<input required name="locationRetentionDays" type="number" min="1" max="365" defaultValue={policy.locationRetentionDays} /></label>
    <fieldset className="attendance-wide"><legend>Working days</legend><div className="attendance-actions">{weekdays.map((day, index) =>
      <label key={day} className="attendance-checkbox"><input type="checkbox" name="workingDays" value={index} defaultChecked={policy.workingDays.includes(index)} />{day}</label>
    )}</div></fieldset>
    <label className="attendance-wide">Public holidays (YYYY-MM-DD, one per line)<textarea rows={3} name="holidays" defaultValue={policy.holidays.join('\n')} /></label>
    <label className="attendance-checkbox attendance-wide"><input type="checkbox" name="exceptionsEnabled" defaultChecked={policy.exceptionsEnabled} />Allow attendance exception and leave submissions</label>
    <div className="attendance-wide"><button type="submit" className="crm-primary-button" disabled={busy}>Save settings</button></div>
  </RefreshForm>;
}

export default function AttendanceManagement({ readOnly = false, delegateId = null }) {
  const [confirmAction, confirmation] = usePortalConfirm();
  const [tab, setTab] = useRefreshState('attendance.tab', 'Records');
  const [filters, setFilters] = useRefreshState('attendance.filters', emptyFilters);
  const [data, setData] = useState(null);
  const [overview, setOverview] = useState(null);
  const [other, setOther] = useState(null);
  const [auditPage, setAuditPage] = useRefreshState('attendance.auditPage', 1);
  const [version, setVersion] = useState(0);
  const [correction, setCorrection] = useRefreshState('attendance.correction', null, (row) => {
    if (!row || readOnly) return null;
    const { _id, userId, date, name, kind, reason, record } = row;
    return { _id, userId, date, name, kind, reason, record: record && {
      checkInAt: record.checkInAt, checkOutAt: record.checkOutAt,
    } };
  });
  const [point, setPoint] = useState(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const query = paramsFor(filters).toString();

  useEffect(() => {
    const controller = new AbortController();
    const refresh = () => apiRequest('/attendance/admin/overview', { signal: controller.signal })
      .then((result) => { if (!controller.signal.aborted) setOverview(result); })
      .catch((error) => { if (!controller.signal.aborted) setError(attendanceError(error)); });
    void refresh();
    const timer = setInterval(() => { if (!document.hidden) void refresh(); }, 30000);
    return () => { controller.abort(); clearInterval(timer); };
  }, [version]);
  useEffect(() => {
    const controller = new AbortController();
    const path = { Records: 'records?' + query, Requests: 'exceptions', 'Audit log': 'audit?page=' + auditPage, Settings: 'settings' }[tab];
    let pending = false;
    async function refresh(background = false) {
      if (pending) return;
      pending = true;
      try {
        const result = await apiRequest('/attendance/admin/' + path, { signal: controller.signal });
        if (controller.signal.aborted) return;
        if (tab === 'Records') setData(result);
        else setOther(result);
      } catch (error) {
        if (!background && !controller.signal.aborted) setError(attendanceError(error));
      } finally {
        pending = false;
        if (!background && !controller.signal.aborted) setLoading(false);
      }
    }
    void refresh();
    const timer = tab === 'Records' && setInterval(() => { if (!document.hidden) void refresh(true); }, 30000);
    return () => { controller.abort(); clearInterval(timer); };
  }, [tab, query, auditPage, version]);

  async function run(operation, message) {
    setBusy(true);
    setMessage('');
    setError('');
    try {
      await operation();
      if (message) {
        setMessage(message);
        setVersion((version) => version + 1);
      }
    } catch (error) { setError(attendanceError(error)); }
    finally { setBusy(false); }
  }

  async function removeAttendance({ record, name, date }) {
    if (busy || !(await confirmAction({
      tone: 'delete', title: 'Delete attendance?', actionLabel: 'Delete record',
      message: `Delete attendance for ${name} on ${date}? This removes the session, login photo and saved locations.`,
    }))) return;
    void run(async () => {
      await apiRequest(`/attendance/admin/records/${record.id}`, { method: 'DELETE', body: '{}' });
      setPoint(null);
      setCorrection(null);
    }, 'Attendance deleted.');
  }

  const zone = data?.policy.timezone || 'Asia/Kolkata';
  const switchTab = (tab) => { setLoading(true); setOther(null); setTab(tab); setError(''); };
  const update = (values) => {
    if (paramsFor(values).toString() === query) return;
    setLoading(true);
    setFilters(values);
    setError('');
  };
  const showEmployee = (candidate) => {
    const date = filters.from || data.from;
    const from = date.slice(0, 7) + '-01';
    const end = new Date(from + 'T00:00:00Z');
    end.setUTCMonth(end.getUTCMonth() + 1, 0);
    update({ ...emptyFilters, employee: candidate, from, to: end.toISOString().slice(0, 10) });
  };
  const setPeriod = (period) => {
    const today = dateIn(zone);
    const start = new Date(today + 'T00:00:00Z');
    if (period === 'week') start.setUTCDate(start.getUTCDate() - 6);
    if (period === 'month') start.setUTCDate(1);
    update({ ...filters, from: start.toISOString().slice(0, 10), to: today, page: 1 });
  };
  return <div className="attendance-workspace">
    <div className="crm-page-heading"><div><h1>Attendance Management</h1><p>Sales and Marketing attendance, work hours, and exceptions.</p></div>
      <button type="button" className="crm-secondary-button" onClick={() => { setVersion((version) => version + 1); setLoading(true); }}><RefreshCw size={16} aria-hidden="true" />Refresh</button></div>
    {confirmation}
    <PortalAlert message={error} title="Attendance error" onDismiss={() => setError('')} />
    <PortalAlert message={message} tone="success" title="Attendance updated" onDismiss={() => setMessage('')} />
    {overview && <><AttendanceStats summary={overview} admin />
      {overview.pendingExceptions > 0 && <p role="status">{overview.pendingExceptions} attendance request(s) awaiting review.</p>}
      {overview.repeatedFailures > 0 && <p role="status">{overview.repeatedFailures} employee(s) had three or more rejected attendance submissions this hour.</p>}</>}
    <nav className="attendance-actions attendance-tabs" aria-label="Attendance sections">
      {tabs.filter((name) => !readOnly || name !== 'Settings').map((name) => <button key={name} type="button" className={tab === name ? 'crm-primary-button' : 'crm-secondary-button'}
        aria-current={tab === name ? 'page' : undefined} onClick={() => { if (tab !== name) switchTab(name); }}>{name}</button>)}
    </nav>
    {!readOnly && correction && correction.userId !== delegateId && <CorrectionForm key={correction._id || correction.userId + correction.date} row={correction} busy={busy} onClose={() => setCorrection(null)}
      onSave={(payload) => run(async () => { await post('corrections', payload); setCorrection(null); }, 'Attendance decision recorded.')} />}
    {point && <AttendanceMap key={`${point.latitude}:${point.longitude}`} point={point} close={() => setPoint(null)} />}
    {loading && <p role="status">Loading attendance…</p>}
    {tab === 'Records' && data && <section className="crm-panel attendance-panel">
      <div className="attendance-toolbar">
        <h2>Attendance records</h2>
        <div className="attendance-actions">
          <a className="crm-secondary-button" href={`${base}/attendance/admin/export?${query}`}>Export CSV</a>
          <button type="button" className="crm-secondary-button" disabled={busy} onClick={() => run(() => exportExcel(filters))}>Export Excel</button>
        </div>
      </div>
      <RefreshForm draftKey="attendance.filters" key={query} className="attendance-form attendance-filters" onSubmit={(event) => {
        event.preventDefault(); update({ ...Object.fromEntries(new FormData(event.currentTarget)), page: 1 });
      }}>
        <div className="attendance-actions attendance-wide">
          {['day', 'week', 'month'].map((period) => <button key={period} type="button" className="crm-secondary-button" onClick={() => setPeriod(period)}>
            {{ day: 'Today', week: 'Last 7 days', month: 'This month' }[period]}</button>)}
        </div>
        <label>From<input type="date" name="from" defaultValue={filters.from || data.from} /></label>
        <label>To<input type="date" name="to" defaultValue={filters.to || data.to} /></label>
        <label>Employee<select name="employee" defaultValue={filters.employee}>
          <option value="">All employees</option>{data.employees.map((employee) => <option key={employee.userId} value={employee.userId}>{employee.name} · {employee.employeeId}</option>)}
        </select></label>
        <label>Department<select name="department" defaultValue={filters.department || ''}>
          <option value="">All departments</option><option>Sales and Marketing</option>
        </select></label>
        <label>Status<select name="status" defaultValue={filters.status}><option value="">All statuses</option>{statuses.map((status) => <option key={status}>{status}</option>)}</select></label>
        <label>Search<input name="search" defaultValue={filters.search} maxLength={160} placeholder="Name, ID, or email" /></label>
        <div className="attendance-actions attendance-wide"><button type="submit" className="crm-primary-button"><ListFilter size={16} aria-hidden="true" />Apply filters</button>
          <button type="button" className="crm-secondary-button" disabled={!filters.employee} onClick={() => showEmployee(filters.employee)}>View selected employee month</button></div>
      </RefreshForm>
      {!loading && <>
        <p>{data.count} results · {formatMinutes(data.summary.minutes)} worked · {data.summary.late} late · {data.summary.absent} absent</p>
        {filters.employee && data.from.endsWith('-01') && !filters.status && !filters.search && data.from.slice(0, 7) === data.to.slice(0, 7) &&
          <EmployeeMonth employee={filters.employee} month={data.from.slice(0, 7)} version={version} />}
        <RecordTable rows={data.rows} timezone={zone} delegateId={delegateId} addressLookupEnabled={!readOnly && data.addressLookupEnabled}
          onMap={setPoint} onCorrect={readOnly ? null : setCorrection} onDelete={removeAttendance} canDelete={data.canDelete} busy={busy} />
        {data.count > 25 && <div className="attendance-actions">
          <button type="button" className="crm-secondary-button" disabled={data.page < 2} onClick={() => update({ ...filters, page: data.page - 1 })}>Previous</button>
          <span>Page {data.page} of {Math.ceil(data.count / 25)}</span>
          <button type="button" className="crm-secondary-button" disabled={data.page * 25 >= data.count} onClick={() => update({ ...filters, page: data.page + 1 })}>Next</button>
        </div>}
      </>}
    </section>}
    {tab === 'Requests' && other?.requests && <section className="crm-panel attendance-panel">
      <h2>Pending exceptions and leave</h2>
      {other.requests.length ? <ul className="attendance-history">{other.requests.map(({ employee, attendanceDate, ...request }) =>
        <li key={request._id}><AttendancePhoto record={request.record} scope="admin" name={employee.name} />
          <strong>{employee.name} · {attendanceDate}</strong><span>{request.kind} · {request.reason}</span>
          {!readOnly && employee.userId !== delegateId && <button type="button" className="crm-secondary-button" onClick={() => setCorrection({ ...request, ...employee, date: attendanceDate })}>Review</button>}</li>
      )}</ul> : <p>No pending requests.</p>}
    </section>}
    {tab === 'Audit log' && other?.audit && <section className="crm-panel attendance-panel">
      <h2>Attendance changes</h2>
      {other.audit.length ? <ul className="attendance-history">{other.audit.map((entry) => <li key={entry._id}>
        <strong>{entry.actorName} · {entry.action}</strong><span>{formatTime(entry.occurredAt, zone)} · {entry.reason}</span>
        <details><summary>Previous and updated values</summary><pre>{JSON.stringify({ previous: entry.before, updated: entry.after }, null, 2)}</pre></details>
      </li>)}</ul> : <p>No changes on this page.</p>}
      <div className="attendance-actions">
        <button type="button" className="crm-secondary-button" disabled={auditPage === 1} onClick={() => { setLoading(true); setAuditPage(auditPage - 1); }}>Previous</button>
        <button type="button" className="crm-secondary-button" disabled={other.audit.length < 25} onClick={() => { setLoading(true); setAuditPage(auditPage + 1); }}>Next</button>
      </div>
    </section>}
    {tab === 'Settings' && other?.timezone && <PolicyForm key={version} policy={other} busy={busy} onSave={(policy) => run(() => post('settings', policy, 'PUT'), 'Attendance settings saved.')} />}
  </div>;
}

function EmployeeMonth({ employee, month, version }) {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    apiRequest(`/attendance/admin/employee/${employee}?month=${month}`, { signal: controller.signal })
      .then(({ rows }) => { setError(''); setRows(rows); })
      .catch((error) => { if (!controller.signal.aborted) setError(attendanceError(error)); });
    return () => controller.abort();
  }, [employee, month, version]);
  if (error) return <PortalAlert message={error} title="Calendar unavailable" />;
  return rows ? <AttendanceCalendar rows={rows} month={month} /> : <p role="status">Loading employee calendar…</p>;
}
