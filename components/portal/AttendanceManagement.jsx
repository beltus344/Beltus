'use client';

import { RefreshForm, useRefreshState } from './PortalRefresh';
import PortalAlert, { usePortalConfirm } from './PortalAlert';

import { DateTime } from 'luxon';
import { useEffect, useState } from 'react';
import AttendanceAnalytics from './AttendanceAnalytics';
import { AttendancePlanning } from './AttendancePlanning';
import { ChartColumn, CalendarDays, Building2, LayoutGrid, Palmtree, CalendarCheck, ChevronDown, Clock3, Download, FileSpreadsheet, History, Inbox,
  ListFilter, MapPin, RefreshCw, Search, Settings2, UserCheck, UserMinus, Users } from 'lucide-react';
import { apiRequest } from '@/lib/api/client';
import { AttendanceCalendar, AttendanceDialog, AttendanceLocationAddress, AttendancePhoto, AutomaticLogoutNotice, Status,
  attendanceError, dayLabel, formatMinutes, formatTime, timeLabel } from './AttendanceShared';

const base = (process.env.NEXT_PUBLIC_CRM_API_URL || '/api/v1').replace(/\/$/, '');
const statuses = ['Attended', 'Present', 'Half day', 'Weekly off', 'Late', 'Absent', 'On Leave', 'Holiday', 'Pending Checkout', 'Missing Checkout', 'Automatic logout', 'Early Departure', 'Below Minimum'];
const sections = [
  ['Overview', LayoutGrid], ['Records', CalendarCheck], ['Calendar', CalendarDays], ['Holidays', Palmtree],
  ['Requests', Inbox, 'Leave requests'], ['Office & geofence', Building2], ['Reports', ChartColumn],
  ['Audit log', History], ['Settings', Settings2],
];
const analytics = ['Overview', 'Calendar', 'Reports'];

export function useAttendanceNavigation(readOnly) {
  const [tab, select] = useRefreshState('attendance.tab', 'Records');
  const [pending, setPending] = useState(0);
  const items = sections.filter(([id]) => !readOnly || id !== 'Settings')
    .map(([id, icon, label = id]) => ({ id, icon, label, count: id === 'Requests' ? pending : undefined }));
  const active = items.find((item) => item.id === tab) || items.find((item) => item.id === 'Records');
  return { items, active, select, setPending };
}
const emptyFilters = { from: '', to: '', employee: '', search: '', status: '', page: 1 };
const dateIn = (zone) => new Intl.DateTimeFormat('sv-SE', { timeZone: zone }).format(new Date());
const paramsFor = (filters) => new URLSearchParams(Object.entries(filters).filter(([, value]) => value !== ''));
const post = (path, body, method = 'POST') => apiRequest(`/attendance/admin/${path}`, { method, body: JSON.stringify(body) });

function Point({ point, recordId, action, enabled, onMap }) {
  return point ? <>
    <AttendanceLocationAddress key={`${recordId}:${point.capturedAt}`} point={point} recordId={recordId} action={action} scope="admin" enabled={enabled} />
    <button type="button" className="attendance-location" onClick={() => onMap(point)}>
      <MapPin size={14} />View map · ±{Math.ceil(point.accuracy)} m
    </button>
  </> : null;
}

function AttendanceMap({ point, close }) {
  const [loadMap, setLoadMap] = useState(false);
  const { latitude, longitude } = point;
  const bbox = [longitude - .006, latitude - .004, longitude + .006, latitude + .004].map((number, index) =>
    Math.max(index % 2 ? -85 : -180, Math.min(index % 2 ? 85 : 180, number))).join(',');
  const marker = encodeURIComponent(`${latitude},${longitude}`);
  return <AttendanceDialog title="Recorded location" onClose={close}><div className="att-stack">
    {point.address && <AttendanceLocationAddress point={point} />}
    <p>{latitude.toFixed(6)}, {longitude.toFixed(6)} · Accuracy ±{Math.ceil(point.accuracy)} m</p>
    <div className="attendance-actions">
      {Math.abs(latitude) < 84.99 && !loadMap && <button type="button" className="att-quiet" onClick={() => setLoadMap(true)}>Load OpenStreetMap</button>}
      <a className="att-quiet" href={`https://www.openstreetmap.org/?mlat=${latitude}&mlon=${longitude}#map=16/${latitude}/${longitude}`}
        target="_blank" rel="noreferrer">Open in OpenStreetMap</a>
    </div>
    {loadMap && <iframe className="attendance-map" referrerPolicy="no-referrer" title="Recorded attendance location"
      src={`https://www.openstreetmap.org/export/embed.html?layer=mapnik&bbox=${encodeURIComponent(bbox)}&marker=${marker}`} />}
  </div></AttendanceDialog>;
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
  if (!rows.length) return <p className="att-empty">No attendance results match these filters.</p>;
  return <div className="attendance-table-wrap">
    <table className="attendance-table">
      <thead><tr>{['Employee', 'Date & hours', 'Login & location', 'Logout & location', 'Status', 'Actions'].map((label) => <th scope="col" key={label}>{label}</th>)}</tr></thead>
      <tbody>{rows.map((row) => {
        const { record } = row;
        const tz = record?.timezone || timezone;
        return <tr key={`${row.userId}:${row.date}`}>
          <td><div className="attendance-identity">
            {record?.checkInPhotoAt ? <AttendancePhoto key={record.id} record={record} scope="admin" name={row.name} />
              : <span aria-hidden="true" className="att-initials">{row.name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join('')}</span>}
            <div><strong>{row.name}</strong><small>{row.employeeId} · {row.department}</small><small>{row.email}</small></div>
          </div></td>
          <td data-label="Date & hours"><strong>{dayLabel(row.date, { month: 'short', day: 'numeric' })}</strong>
            <small>{record?.open ? 'In progress' : formatMinutes(record?.workingDurationMinutes)}</small></td>
          <td data-label="Login & location"><strong>{timeLabel(record?.checkInAt, tz)}</strong>
            <Point point={record?.checkInLocation} recordId={record?.id} action="check-in" enabled={addressLookupEnabled} onMap={onMap} /></td>
          <td data-label="Logout & location"><strong>{timeLabel(record?.checkOutAt, tz)}</strong>
            {record?.checkOutMethod === 'automatic-midnight' ? <AutomaticLogoutNotice />
              : <Point point={record?.checkOutLocation} recordId={record?.id} action="check-out" enabled={addressLookupEnabled} onMap={onMap} />}</td>
          <td data-label="Status"><Status status={row.status} />
            {row.off && <small>{row.off.name} · {row.off.paid ? 'Paid' : 'Unpaid'}</small>}
            {row.leaveType && <small>{row.leaveType} leave</small>}
            {record?.late && row.status !== 'Late' && <small>Late arrival</small>}{record?.missingCheckout && <small>Missing check-out</small>}
            {record?.early && <small>Early departure</small>}{record?.belowMinimum && <small>Below minimum hours</small>}</td>
          <td>{onCorrect && row.userId !== delegateId ? <details className="attendance-row-actions" name="attendance-row-actions">
            <summary className="att-quiet" aria-label={`Actions for ${row.name} on ${row.date}`}>Actions <ChevronDown size={14} aria-hidden="true" /></summary>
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

function CorrectionForm({ row, busy, onSave, onClose, error, zone }) {
  const [reject, setReject] = useRefreshState('attendance.reject', false);
  const isLeave = row.kind === 'leave';
  const timezone = row.record?.timezone || zone;
  const dateTime = (value) => value ? DateTime.fromISO(value, { zone: timezone }).toFormat("yyyy-MM-dd'T'HH:mm") : '';
  return <AttendanceDialog title={row._id ? 'Review request' : 'Correct attendance'} onClose={onClose} busy={busy}>
    <div className="att-stack">
    {error && <div className="att-warning" role="alert">{error}</div>}
    <div className="attendance-identity">
      <AttendancePhoto record={row.record} scope="admin" name={row.name} />
      <p>{row.name} · {row.date}{row.kind ? ' · ' + (row.leaveType || row.kind) : ''}</p>
    </div>
    {row.reason && <p>Employee reason: {row.reason}</p>}
    <RefreshForm draftKey="attendance.correction" className="attendance-form" onSubmit={(event) => {
      event.preventDefault();
      const values = new FormData(event.currentTarget);
      const iso = (name) => {
        const local = values.get(name);
        if (!local) return undefined;
        // Preserve seconds, original GPS and method when the time wasn't edited.
        if (dateTime(row.record?.[name]) === local) return row.record[name];
        return DateTime.fromISO(local, { zone: timezone }).toUTC().toISO();
      };
      onSave({ userId: row.userId, date: row.date, exceptionId: row._id, reject, reason: values.get('reason'),
        checkInAt: iso('checkInAt'), checkOutAt: iso('checkOutAt') });
    }}>
      {row._id && <label>Decision<select value={reject ? 'reject' : 'approve'} onChange={(event) => setReject(event.target.value === 'reject')}>
        <option value="approve">Approve</option><option value="reject">Reject</option>
      </select></label>}
      {!reject && !isLeave && <>
        <p className="attendance-wide">Local time · {timezone}</p>
        <label>Login<input name="checkInAt" type="datetime-local" required defaultValue={dateTime(row.record?.checkInAt)} /></label>
        <label>Logout<input name="checkOutAt" type="datetime-local" required={row.kind === 'check-out'} defaultValue={dateTime(row.record?.checkOutAt)} /></label>
      </>}
      <label className="attendance-wide">Reason<textarea name="reason" required minLength={3} maxLength={300} rows={2} /></label>
      <div className="attendance-wide"><button type="submit" className="att-primary" disabled={busy}>{busy ? 'Saving…' : 'Save decision'}</button></div>
    </RefreshForm>
    </div>
  </AttendanceDialog>;
}

function PolicyForm({ policy, onSave, busy }) {
  return <RefreshForm draftKey="attendance.settings" className="att-panel attendance-panel attendance-form" onSubmit={(event) => {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const int = (key) => Number(fields.get(key));
    onSave({
      timezone: fields.get('timezone').trim(), start: fields.get('start'), end: fields.get('end'),
      graceMinutes: int('graceMinutes'), breakMinutes: int('breakMinutes'), minimumMinutes: int('minimumMinutes'),
      workingDays: policy.workingDays, holidays: [],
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

    <label className="attendance-checkbox attendance-wide"><input type="checkbox" name="exceptionsEnabled" defaultChecked={policy.exceptionsEnabled} />Allow attendance exception and leave submissions</label>
    <div className="attendance-wide"><button type="submit" className="att-primary" disabled={busy}>Save settings</button></div>
  </RefreshForm>;
}

export default function AttendanceManagement({ navigation, readOnly = false, delegateId = null }) {
  const [confirmAction, confirmation] = usePortalConfirm();
  const { active: { id: tab }, select: switchTab, setPending } = navigation;
  const [previousTab, setPreviousTab] = useState(tab);
  const [filters, setFilters] = useRefreshState('attendance.filters', emptyFilters);
  const [expanded, setExpanded] = useRefreshState('attendance.advanced', false);
  const [data, setData] = useState(null);
  const [overview, setOverview] = useState(null);
  const [other, setOther] = useState(null);
  const [auditPage, setAuditPage] = useRefreshState('attendance.auditPage', 1);
  const [version, setVersion] = useState(0);
  const [correction, setCorrection] = useRefreshState('attendance.correction', null, (row) => {
    if (!row || readOnly) return null;
    const { _id, userId, date, name, kind, leaveType, reason, record } = row;
    return { _id, userId, date, name, kind, leaveType, reason, record: record && {
      checkInAt: record.checkInAt, checkOutAt: record.checkOutAt, timezone: record.timezone,
    } };
  });
  const [point, setPoint] = useState(null);
  const [exporting, setExporting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(!analytics.includes(tab));
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const query = paramsFor(filters).toString();

  // The sidebar and overview shortcuts can both change sections. Keep record
  // filters, but never render a previous section's response in the new one.
  if (tab !== previousTab) {
    setPreviousTab(tab);
    setLoading(!analytics.includes(tab));
    setOther(null);
    setError('');
  }

  useEffect(() => {
    const controller = new AbortController();
    const refresh = () => apiRequest('/attendance/admin/overview', { signal: controller.signal })
      .then((result) => {
        if (controller.signal.aborted) return;
        setOverview(result);
        setPending(result.pendingExceptions || 0);
      })
      .catch((error) => { if (!controller.signal.aborted) setError(attendanceError(error)); });
    void refresh();
    const visible = () => { if (!document.hidden) void refresh(); };
    const timer = setInterval(visible, 30000);
    document.addEventListener('visibilitychange', visible);
    return () => { controller.abort(); clearInterval(timer); document.removeEventListener('visibilitychange', visible); };
  }, [version, setPending]);
  useEffect(() => {
    const controller = new AbortController();
    const path = { Records: 'records?' + query, Requests: 'exceptions', 'Audit log': 'audit?page=' + auditPage,
      Holidays: 'planning', 'Office & geofence': 'planning', Settings: 'settings' }[tab];
    if (!path) return;
    if (tab === 'Settings') {
      apiRequest('/attendance/admin/planning', { signal: controller.signal })
        .then((result) => { if (!controller.signal.aborted) setOther((current) => ({ ...current, planning: result })); })
        .catch((err) => { if (!controller.signal.aborted) setError(attendanceError(err)); });
    }
    let pending = false;
    async function refresh(background = false) {
      if (pending) return;
      pending = true;
      try {
        const result = await apiRequest('/attendance/admin/' + path, { signal: controller.signal });
        if (controller.signal.aborted) return;
        if (tab === 'Records') setData(result);
        else if (tab === 'Settings') setOther((current) => ({ ...current, ...result }));
        else setOther(result);
      } catch (error) {
        if (!background && !controller.signal.aborted) setError(attendanceError(error));
      } finally {
        pending = false;
        if (!background && !controller.signal.aborted) setLoading(false);
      }
    }
    void refresh();
    const visible = () => { if (!document.hidden) void refresh(true); };
    const timer = ['Records', 'Requests'].includes(tab) && setInterval(visible, 30000);
    if (timer) document.addEventListener('visibilitychange', visible);
    return () => { controller.abort(); clearInterval(timer); document.removeEventListener('visibilitychange', visible); };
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

  const zone = overview?.timezone || data?.policy?.timezone || 'Asia/Kolkata';
  const openRecords = (params) => { setFilters({ ...emptyFilters, ...params }); if (tab !== 'Records') switchTab('Records'); };
  const update = (values) => {
    if (paramsFor(values).toString() === query) return;
    if (values.from && values.to && values.to < values.from) {
      setError('Choose an end date on or after the start date.');
      return;
    }
    setLoading(true);
    setFilters(values);
    setError('');
  };
  const showEmployee = (candidate, date) => {
    const from = date.slice(0, 7) + '-01';
    const end = new Date(from + 'T00:00:00Z');
    end.setUTCMonth(end.getUTCMonth() + 1, 0);
    update({ ...emptyFilters, employee: candidate, from, to: end.toISOString().slice(0, 10) });
  };
  const today = overview?.today || dateIn(zone);
  const yesterday = new Date(Date.parse(today) - 86400000).toISOString().slice(0, 10);
  const weekStart = new Date(Date.parse(today) - 6 * 86400000).toISOString().slice(0, 10);
  const monthStart = today.slice(0, 7) + '-01';
  const ranges = [
    ['Today', '', ''], ['Yesterday', yesterday, yesterday], ['Last 7 days', weekStart, today], ['This month', monthStart, today],
  ];
  const exportOptions = <div className="attendance-actions">
    <a className="att-quiet" href={base + '/attendance/admin/export?' + query} onClick={() => setExporting(false)}><Download size={15} />CSV</a>
    <button type="button" className="att-quiet" disabled={busy} onClick={() => {
      setExporting(false);
      void run(() => exportExcel(filters));
    }}><FileSpreadsheet size={16} />Excel</button>
  </div>;
  const filtered = Object.entries(filters).some(([key, value]) => key !== 'page' && value);
  return <div className="attendance-workspace">
    <header className="att-heading">
      <div><h1>Attendance Management</h1><p>{overview?.teams?.length === 1 ? overview.teams[0] : 'Team attendance'} · {dayLabel(today, { weekday: 'long', day: 'numeric', month: 'long' })}</p></div>
      <button type="button" className="att-quiet" aria-label="Refresh" disabled={loading && !analytics.includes(tab)}
        onClick={() => { setVersion((version) => version + 1); setLoading(!analytics.includes(tab)); }}><RefreshCw size={16} /><span>Refresh</span></button>
    </header>
    {confirmation}
    {!correction && <PortalAlert message={error} title="Attendance error" onDismiss={() => setError('')} />}
    <PortalAlert message={message} tone="success" title="Attendance updated" onDismiss={() => setMessage('')} />
    {overview && <>
      {['Overview', 'Records'].includes(tab) && <TeamToday overview={overview} expanded={tab === 'Overview'} onSelect={(status) => status === 'Holidays' ? switchTab(status) : openRecords(status === 'Automatic logout' ? { status, from: yesterday, to: yesterday } : { status })} />}
      {overview.repeatedFailures > 0 && <div className="att-warning" role="status">{overview.repeatedFailures} employee(s) had three or more rejected submissions this hour.</div>}
    </>}
    {!readOnly && correction && correction.userId !== delegateId && <CorrectionForm key={correction._id || correction.userId + correction.date}
      row={correction} zone={zone} error={error} busy={busy} onClose={() => { setError(''); setCorrection(null); }}
      onSave={(payload) => run(async () => { await post('corrections', payload); setCorrection(null); }, 'Attendance decision recorded.')} />}
    {point && <AttendanceMap key={`${point.latitude}:${point.longitude}`} point={point} close={() => setPoint(null)} />}
    {loading && !analytics.includes(tab) && <p role="status">Loading attendance…</p>}
    {analytics.includes(tab) && <AttendanceAnalytics tab={tab} overview={overview} today={today} version={version}
      onRecords={openRecords} busy={busy} onExport={(values) => run(() => exportExcel(values))} />}
    {(tab === 'Settings' ? other?.planning?.plan : other?.plan) && <AttendancePlanning key={tab}
      tab={tab} data={tab === 'Settings' ? other.planning : other} today={today} readOnly={readOnly} onSave={(msg) => {
        setMessage(msg); setVersion((v) => v + 1);
      }}/>}
    {tab === 'Records' && data && <section className="att-panel attendance-panel">
      <div className="attendance-toolbar att-record-tools">
        <div className="att-periods" role="group" aria-label="Date ranges">
          {ranges.map(([label, from, to]) => <button key={label} type="button"
            aria-pressed={filters.from === from && filters.to === to}
            onClick={() => update({ ...filters, from, to, page: 1 })}>{label}</button>)}
        </div>
        {exportOptions}
        <button className="att-icon" aria-label="Export attendance" type="button" onClick={() => setExporting(true)}><Download size={18} /></button>
      </div>
      {exporting && <AttendanceDialog title="Export attendance" onClose={() => setExporting(false)}>
        <div className="att-stack">
          <p>{data.count} results · {dayLabel(data.from)}{data.to !== data.from && ' – ' + dayLabel(data.to)}</p>
          {exportOptions}
        </div>
      </AttendanceDialog>}
      <RefreshForm draftKey="attendance.filters" key={query + data.from + data.to} className="att-filter-form" onSubmit={(event) => {
        event.preventDefault();
        const values = Object.fromEntries(new FormData(event.currentTarget));
        if (!filters.from && !filters.to && values.from === today && values.to === today) {
          values.from = ''; values.to = '';
        }
        update({ ...values, page: 1 });
        setExpanded(false);
      }}>
        <div className="att-filter-bar" data-expanded={expanded || Boolean(filters.status)}>
          <label className="att-search"><Search size={17} /><input type="search" aria-label="Search" name="search" defaultValue={filters.search} maxLength={160} placeholder="Search" title="Search by name, employee ID or email" /></label>
          <select aria-label="Status" name="status" defaultValue={filters.status}><option value="">All statuses</option>{statuses.map((status) => <option key={status}>{status}</option>)}</select>
          <button type="button" className="att-quiet" aria-label="Filters" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}><ListFilter size={17} /><span>Filters</span></button>
          <button type="submit" className="att-primary">Apply</button>
        </div>
        <div className="attendance-form att-filters" hidden={!expanded}>
          <label>From<input type="date" name="from" defaultValue={filters.from || data.from} /></label>
          <label>To<input type="date" name="to" defaultValue={filters.to || data.to} /></label>
          <label>Employee<select name="employee" defaultValue={filters.employee}>
            <option value="">All employees</option>{data.employees.map((employee) => <option key={employee.userId} value={employee.userId}>{employee.name} · {employee.employeeId}</option>)}
          </select></label>
          <label>Department<select name="department" defaultValue={filters.department || ''}>
            <option value="">All departments</option>{(overview?.teams || ['Sales and Marketing']).map((team) => <option key={team}>{team}</option>)}
          </select></label>
          <div className="attendance-actions attendance-wide">
            <button type="button" className="att-quiet" onClick={(event) => {
              const fields = new FormData(event.currentTarget.form);
              if (fields.get('employee')) showEmployee(fields.get('employee'), fields.get('from') || data.from);
              else setError('Select an employee to view their monthly calendar.');
            }}>Employee calendar</button>
            <button className="att-primary" type="submit">Apply filters</button>
          </div>
        </div>
      </RefreshForm>
      {!loading && <>
        <div className="attendance-toolbar att-result">
          <p><strong>{data.count} {data.count === 1 ? 'result' : 'results'}</strong>
            {filters.employee && ' · ' + (data.employees.find((item) => item.userId === filters.employee)?.name || 'Selected employee')}
            {' · '}{dayLabel(data.from)}{data.to !== data.from && ' – ' + dayLabel(data.to)}
            {' · '}{formatMinutes(data.summary.minutes)} worked · {data.summary.late} late · {data.summary.absent} absent</p>
          {filtered && <button type="button" className="att-text" onClick={() => update(emptyFilters)}>Clear filters</button>}
        </div>
        {filters.employee && data.from.endsWith('-01') && !filters.status && !filters.search && data.from.slice(0, 7) === data.to.slice(0, 7) &&
          <EmployeeMonth employee={filters.employee} month={data.from.slice(0, 7)} version={version} />}
        <RecordTable rows={data.rows} timezone={zone} delegateId={delegateId} addressLookupEnabled={!readOnly && data.addressLookupEnabled}
          onMap={setPoint} onCorrect={readOnly ? null : setCorrection} onDelete={removeAttendance} canDelete={data.canDelete} busy={busy} />
        {data.count > 25 && <div className="attendance-actions">
          <button type="button" className="att-quiet" disabled={data.page < 2} onClick={() => update({ ...filters, page: data.page - 1 })}>Previous</button>
          <span>Page {data.page} of {Math.ceil(data.count / 25)}</span>
          <button type="button" className="att-quiet" disabled={data.page * 25 >= data.count} onClick={() => update({ ...filters, page: data.page + 1 })}>Next</button>
        </div>}
      </>}
    </section>}
    {tab === 'Requests' && other?.requests && <section className="att-panel attendance-panel">
      <h2>Pending exceptions and leave</h2>
      {other.requests.length ? <ul className="attendance-history">{other.requests.map(({ employee, attendanceDate, ...request }) =>
        <li key={request._id}><AttendancePhoto record={request.record} scope="admin" name={employee.name} />
          <strong>{employee.name} · {attendanceDate}</strong><span>{request.leaveType ? request.leaveType + ' leave' : request.kind} · {request.reason}</span>
          {!readOnly && employee.userId !== delegateId && <button type="button" className="att-quiet" onClick={() => setCorrection({ ...request, ...employee, date: attendanceDate })}>Review</button>}</li>
      )}</ul> : <p className="att-empty">No pending requests.</p>}
    </section>}
    {tab === 'Audit log' && other?.audit && <section className="att-panel attendance-panel">
      <h2>Attendance changes</h2>
      {other.audit.length ? <ul className="attendance-history">{other.audit.map((entry) => <li key={entry._id}>
        <strong>{entry.actorName} · {entry.action}</strong><span>{formatTime(entry.occurredAt, zone)} · {entry.reason}</span>
        <details><summary>Previous and updated values</summary><pre>{JSON.stringify({ previous: entry.before, updated: entry.after }, null, 2)}</pre></details>
      </li>)}</ul> : <p className="att-empty">No changes on this page.</p>}
      <div className="attendance-actions">
        <button type="button" className="att-quiet" disabled={auditPage === 1} onClick={() => { setLoading(true); setAuditPage(auditPage - 1); }}>Previous</button>
        <button type="button" className="att-quiet" disabled={other.audit.length < 25} onClick={() => { setLoading(true); setAuditPage(auditPage + 1); }}>Next</button>
      </div>
    </section>}
    {tab === 'Settings' && !readOnly && other?.timezone && <PolicyForm key={other.timezone} policy={other} busy={busy} onSave={(policy) => run(() => post('settings', policy, 'PUT'), 'Attendance settings saved.')} />}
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
  return rows ? <AttendanceCalendar admin rows={rows} month={month} /> : <p role="status">Loading employee calendar…</p>;
}

function TeamToday({ overview, expanded, onSelect }) {
  const { total, present, absent, active, complete, missing, late, early, average } = overview;
  return <section className="att-team" aria-label="Today’s team attendance">
    <div className="att-total"><button className="ac-metric-link" type="button" aria-label="View present employees" onClick={() => onSelect('Attended')} />
      <div><span><Users size={17} />Present today</span>
        <strong>{present}<small> / {total}</small></strong>
        <p>{complete} completed today</p>
      </div>
      <div className="att-ring" style={{ '--rate': (total ? 100 * present / total : 0) + '%' }}>
        {total ? Math.round(100 * present / total) + '%' : '—'}
      </div>
    </div>
    {[
      ['On shift', active, UserCheck, 'Missing logout · ' + missing, 'green', 'Pending Checkout'],
      ['Absent', absent, UserMinus, 'Early exits · ' + early, 'red'],
      ['Late arrivals', late, Clock3, 'Avg. shift · ' + formatMinutes(average), 'gold', 'Late'],
      ...(expanded ? [
        ['Total employees', total, Users, 'Attendance enabled', 'green', ''],
        ['On leave', overview.leave || 0, CalendarDays, 'Including half days', 'gold', 'On Leave'],
        ['Automatic logout', overview.automaticYesterday || 0, Clock3, 'Yesterday’s shifts', 'red', 'Automatic logout'],
        ['Upcoming holidays', overview.upcomingCount ?? overview.upcoming?.length ?? 0, Palmtree, overview.upcoming?.[0]?.name || 'Open calendar', 'green', 'Holidays'],
      ] : []),
    ].map(([label, value, Icon, detail, color, status = label]) => <div key={label} className="att-metric" data-color={color}>
      <button type="button" className="ac-metric-link" aria-label={'View ' + label} onClick={() => onSelect(status)} />
      <span><Icon size={17} />{label}</span>
      <strong>{value}</strong><p>{detail}</p>
    </div>)}
  </section>;
}
