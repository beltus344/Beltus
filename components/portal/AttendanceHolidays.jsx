'use client';

import { useEffect, useState } from 'react';
import { CalendarDays, Download, FileUp, Palmtree, PenLine, Plus, Trash2 } from 'lucide-react';
import { apiRequest } from '@/lib/api/client';
import { useRefreshState } from './PortalRefresh';
import { AttendanceCalendar, AttendanceDialog, attendanceError, dayLabel } from './AttendanceShared';

const apiBase = (process.env.NEXT_PUBLIC_CRM_API_URL || '/api/v1').replace(/\/$/, '');
const categories = ['National', 'Festival', 'Company', 'Emergency', 'Weekly off'];
const heading = 'Name,Start,End,Type,Department,Paid,Description';
const sample = heading + '\r\nCompany day,2027-01-04,2027-01-04,Company,,Yes,Office closed';
const dateText = (date) => dayLabel(date, { day: 'numeric', month: 'short', year: 'numeric' });
const byDate = (a, b) => a.start.localeCompare(b.start);
const id = () => crypto.randomUUID();

export async function parseHolidays(file, teams) {
  if (file.size > 2000000) throw Error('Choose a spreadsheet smaller than 2 MB.');
  let rows;
  if (/\.xlsx$/i.test(file.name)) {
    const { default: read } = await import('read-excel-file');
    rows = await read(file);
  } else {
    const { default: csv } = await import('papaparse');
    const result = csv.parse(await file.text(), { skipEmptyLines: 'greedy', delimiter: ',' });
    if (result.errors.length) throw Error('Check your CSV formatting.');
    rows = result.data;
  }
  const headers = rows.shift()?.map((cell) => String(cell).trim().toLowerCase());
  if (!headers?.includes('name') || !headers.includes('start') || !rows.length || rows.length > 366) {
    throw Error('Include Name and Start columns and 1 to 366 holidays. Download the CSV example for the supported format.');
  }
  return rows.map((row, index) => {
    const field = (name) => {
      const cell = row[headers.indexOf(name)];
      return cell instanceof Date ? cell.toISOString().slice(0, 10) : String(cell ?? '').trim();
    };
    const start = field('start'), end = field('end') || start;
    const type = categories.find((name) => name.toLowerCase() === (field('type') || 'Company').toLowerCase());
    const paid = (field('paid') || 'yes').toLowerCase();
    const department = field('department') ? teams.find((team) => team.toLowerCase() === field('department').toLowerCase()) : '';
    const validDate = (value) => /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().startsWith(value);
    if (!field('name') || !validDate(start) || !validDate(end) || end < start || !type || department == null || !['yes','no','true','false'].includes(paid)) {
      throw Error('Check row ' + (index + 2) + '. Use YYYY-MM-DD, a listed department or blank, and Yes or No for Paid.');
    }
    return { id: id(), name: field('name'), start, end, type, paid: ['yes', 'true'].includes(paid), department, description: field('description') };
  });
}

export function HolidayNotice({ schedule, today }) {
  const next = schedule?.todayOff || schedule?.upcoming?.[0];
  if (!next) return null;
  const days = Math.round((Date.parse(next.start) - Date.parse(today)) / 86400000);
  return <aside className="ac-notice">
    <span className="ac-illustration"><Palmtree size={25} /></span>
    <div><small>{schedule.todayOff ? 'Today · ' + (next.paid ? 'Paid' : 'Unpaid') : 'Next holiday · ' + (days === 1 ? 'Tomorrow' : 'In ' + days + ' days')}</small>
      <h3>{next.name}</h3>
      {next.description && <p>{next.description}</p>}
      <p>{schedule.todayOff ? (schedule.nextWork ? 'Next working day · ' + dateText(schedule.nextWork) : 'Enjoy your day off.') : dateText(next.start)}</p>
    </div>
  </aside>;
}

export function HolidayList({ events, today, onEdit, onDelete, employee = false, compact = false, yearState }) {
  const ownYear = useRefreshState('holidays.viewYear', today.slice(0, 4));
  const [year, setYear] = yearState || ownYear;
  const years = Array.from(new Set([year, ...[-1,0,1,2].map((n) => String(Number(today.slice(0, 4)) + n)),
    ...events.flatMap((item) => [item.start.slice(0, 4), item.end.slice(0, 4)])])).sort();
  const visible = events.filter((item) => compact || (item.start.slice(0, 4) <= year && item.end.slice(0, 4) >= year)).sort(byDate);
  return <div className="att-stack">
    {!compact && <div className="attendance-toolbar">
      <div className="attendance-actions"><select aria-label="Holiday year" value={year} onChange={(e) => setYear(e.target.value)}>{years.map((y) => <option key={y}>{y}</option>)}</select>
        <strong>{visible.length} scheduled</strong></div>
      <a className="att-quiet" href={apiBase + '/attendance/' + (employee ? 'schedule' : 'admin') + '/holidays.pdf?year=' + year}><Download size={16}/>Annual PDF</a>
    </div>}
    {visible.length ? <ul className="ac-list">{visible.map((item) => <li key={item.id}>
      <div className="ac-date"><small>{dayLabel(item.start, { month: 'short' })}</small><strong>{item.start.slice(-2)}</strong></div>
      <div className="ac-title"><strong>{item.name}</strong>
        <p>{dateText(item.start)}{item.end !== item.start && ' – ' + dateText(item.end)} · {item.type}</p>
        <p>{item.department || 'All departments'} · {item.paid ? 'Paid' : 'Unpaid'}</p>
        {item.description && <p>{item.description}</p>}</div>
      {onEdit && <div className="attendance-actions">
        <button type="button" className="att-icon" aria-label={'Edit ' + item.name} onClick={() => onEdit(item)}><PenLine size={16}/></button>
        <button type="button" className="att-icon" aria-label={'Delete ' + item.name} onClick={() => onDelete(item)}><Trash2 size={16}/></button></div>}
    </li>)}</ul> : <p className="att-empty">No holidays scheduled for this period.</p>}
  </div>;
}

export function Holidays({ today, plan, teams, mailEnabled, save, busy, readOnly }) {
  const yearState = useRefreshState('holidays.year', today.slice(0, 4));
  const [draft, setDraft] = useRefreshState('holidays.draft', null);
  const [notify, setNotify] = useRefreshState('holidays.notify', false);
  const [error, setError] = useState('');
  const [reading, setReading] = useState(false);
  const item = draft?.item;
  const open = (action, item) => { setDraft({ action, item, revision: plan.revision }); setNotify(false); setError(''); };
  const change = (fields) => setDraft({ ...draft, item: { ...item, ...fields } });
  const submit = async (e) => {
    e.preventDefault();
    if (plan.revision !== draft.revision) return setError('The calendar changed. Reopen this form to use the latest dates.');
    const events = plan.events.filter((entry) => entry.id !== item?.id);
    if (draft.action === 'Import holidays') events.push(...draft.rows);
    else if (draft.action !== 'Delete holiday') events.push(item);
    setError('');
    try {
      await save({ events }, notify);
      if (draft.action !== 'Delete holiday') yearState[1]((item || draft.rows[0]).start.slice(0,4));
      setDraft(null);
    } catch (err) { setError(attendanceError(err)); }
  };
  return <section className="att-panel att-stack">
    <div className="attendance-toolbar"><div><h2>Holiday calendar</h2><p>Updates appear automatically in employee calendars.</p></div>
      {!readOnly && <div className="attendance-actions">
        <button type="button" className="att-quiet" onClick={() => open('Import holidays')}><FileUp size={16}/>Import</button>
        <button type="button" className="att-primary" onClick={() => open('Add holiday', {
          id: id(), start: yearState[0] === today.slice(0, 4) ? today : yearState[0] + '-01-01', end: yearState[0] === today.slice(0, 4) ? today : yearState[0] + '-01-01', name: '', department: '', type: 'Company', paid: true, description: '',
        })}><Plus size={16}/>Add holiday</button>
      </div>}
    </div>
    <HolidayList yearState={yearState} events={plan.events} today={today} onEdit={!readOnly && ((item) => open('Edit holiday', item))} onDelete={(item) => open('Delete holiday', item)} />
    {!readOnly && draft && <AttendanceDialog title={draft.action} busy={busy || reading} onClose={() => setDraft(null)}>
      <form className="attendance-form" onSubmit={submit}>
        {draft.action === 'Delete holiday' ? <p className="attendance-wide">Remove {item.name} from all affected calendars? This can change attendance and upcoming payroll calculations.</p>
          : draft.action === 'Import holidays' ? <div className="attendance-wide att-stack">
            <p>Upload CSV or Excel (.xlsx) with one holiday per row. Use YYYY-MM-DD dates. Leave Department blank for everyone.</p>
            <a download="Beltus-holiday-example.csv" className="att-quiet" href={'data:text/csv;charset=utf-8,' + encodeURIComponent(sample)}>Download example CSV</a>
            <input aria-label="Holiday spreadsheet" type="file" accept=".csv,.xlsx" disabled={reading || busy} onChange={async (e) => {
              const file = e.target.files[0];
              if (!file) return;
              setReading(true); setError(''); setDraft({ ...draft, rows: [] });
              try { setDraft({ ...draft, rows: await parseHolidays(file, teams) }); }
              catch (err) { setError(err.message); } finally { setReading(false); }
            }}/>
            {reading && <p>Reading spreadsheet…</p>}
            {draft.rows?.length > 0 && <><strong>Review {draft.rows.length} holidays</strong><HolidayList events={draft.rows} today={today} compact /></>}
          </div> : <>
            <label className="attendance-wide">Holiday name<input required maxLength={100} value={item.name} onChange={(e) => change({ name: e.target.value })} /></label>
            <label>Start date<input required type="date" value={item.start} onChange={(e) => change({ start: e.target.value,
              end: item.end === item.start || item.end < e.target.value ? e.target.value : item.end })}/></label>
            <label>End date<input required type="date" min={item.start} value={item.end} onChange={(e) => change({ end: e.target.value })}/></label>
            <label>Holiday type<select value={item.type} onChange={(e) => change({ type: e.target.value })}>{categories.map((title) => <option key={title}>{title}</option>)}</select></label>
            <label>Department<select value={item.department} onChange={(e) => change({ department: e.target.value })}><option value="">All departments</option>{teams.map((team) => <option key={team}>{team}</option>)}</select></label>
            <label className="attendance-wide">Description<textarea rows={2} maxLength={500} value={item.description} onChange={(e) => change({ description: e.target.value })}/></label>
            <label className="attendance-checkbox attendance-wide"><input type="checkbox" checked={item.paid} onChange={(e) => change({ paid: e.target.checked })}/>Paid holiday</label>
          </>}
        <label className="attendance-checkbox attendance-wide"><input type="checkbox" disabled={!mailEnabled} checked={notify} onChange={(e) => setNotify(e.target.checked)}/>
          {mailEnabled ? 'Email affected employees' : 'Employee email is not configured'}</label>
        {error && <p className="att-warning attendance-wide" role="alert">{error}</p>}
        <button className="att-primary attendance-wide" disabled={busy || reading || (!item && !draft.rows?.length)}>{busy ? 'Saving…' : draft.action === 'Delete holiday' ? draft.action : 'Publish holidays'}</button>
      </form>
    </AttendanceDialog>}
  </section>;
}

export function EmployeeSchedule() {
  const [month, setMonth] = useRefreshState('holidays.month', '');
  const [report, setReport] = useState();
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    const refresh = () => apiRequest('/attendance/schedule' + (month ? '?month=' + month : ''), { signal: controller.signal })
      .then((data) => { if (!controller.signal.aborted) { setReport(data); setError(''); } })
      .catch((err) => { if (!controller.signal.aborted) setError(attendanceError(err)); });
    void refresh();
    const timer = setInterval(refresh, 30000);
    return () => { clearInterval(timer); controller.abort(); };
  }, [month]);
  return <div className="attendance-workspace"><h1>My holiday calendar</h1>
    {error && <p role="alert">{error}</p>}
    {report && <><HolidayNotice schedule={report.schedule} today={report.businessDate}/>
      <div className="att-panel att-stack"><div className="attendance-actions"><CalendarDays size={18}/>
        <input type="month" aria-label="Month" value={month || report.businessDate.slice(0, 7)} onChange={(e) => setMonth(e.target.value)} /></div>
        <AttendanceCalendar rows={report.rows} month={report.rows[0].date.slice(0, 7)} today={report.businessDate} scheduleOnly/>
        <HolidayList events={report.schedule.events} today={report.businessDate} employee/></div></>}
  </div>;
}
