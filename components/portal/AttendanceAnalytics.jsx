'use client';

import { useEffect, useState } from 'react';
import { ArrowUpRight, Download, FileSpreadsheet } from 'lucide-react';
import { apiRequest } from '@/lib/api/client';
import { AttendanceCalendar, attendanceError, dayLabel, formatMinutes } from './AttendanceShared';
import { HolidayList } from './AttendanceHolidays';
import { useRefreshState } from './PortalRefresh';

const base = (process.env.NEXT_PUBLIC_CRM_API_URL || '/api/v1').replace(/\/$/, '');

export default function AttendanceAnalytics({ tab, today, overview, onRecords, onExport, version, busy }) {
  const [month, setMonth] = useRefreshState('attendance.chartMonth', '');
  const [employee, setEmployee] = useRefreshState('attendance.chartPerson', '');
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const period = month || today.slice(0, 7);
  const query = '?month=' + period + (employee ? '&employee=' + employee : '');
  useEffect(() => {
    const controller = new AbortController();
    async function refresh() {
      if (document.hidden) return;
      try {
        const data = await apiRequest('/attendance/admin/month' + query, { signal: controller.signal });
        if (!controller.signal.aborted) { setResult({ ...data, query }); setError(''); }
      } catch (err) { if (!controller.signal.aborted) setError(attendanceError(err)); }
    }
    void refresh();
    const timer = setInterval(refresh, 30000);
    document.addEventListener('visibilitychange', refresh);
    return () => { controller.abort(); clearInterval(timer); document.removeEventListener('visibilitychange', refresh); };
  }, [version, query]);
  const report = result?.query === query ? result : null;
  const summary = report?.summary;
  const filters = report && { from: report.from, to: report.to, ...(employee && { employee }) };
  const peak = Math.max(1, ...(report?.days || []).map((day) => day.minutes));
  return <>
    <section className="att-panel att-stack">
      <div className="attendance-toolbar"><h2>{tab === 'Calendar' ? 'Attendance calendar' : 'Monthly attendance'}</h2>
        <div className="attendance-actions ac-range">
          <input aria-label="Report month" type="month" value={period} onChange={(e) => setMonth(e.target.value)}/>
          <select aria-label="Report employee" value={employee} onChange={(e) => setEmployee(e.target.value)}>
            <option value="">Whole team</option>
            {result?.employees.map((person) => <option key={person.userId} value={person.userId}>{person.name} · {person.employeeId}</option>)}
          </select>
        </div>
      </div>
      {error && <p className="att-warning" role="alert">{error}</p>}
      {!report && !error && <p role="status">Loading monthly attendance…</p>}
      {report && <>
        <dl className="ac-totals">{[['Hours worked', formatMinutes(summary.minutes)], ['Attendance', summary.percentage == null ? '—' : summary.percentage + '%'],
          ['Late arrivals', summary.late], ['Days absent', summary.absent]].map(([label, count]) => <div key={label}><dt>{label}</dt><dd>{count}</dd></div>)}</dl>
        {tab === 'Calendar' ? employee ? <AttendanceCalendar admin rows={report.rows} month={period} today={today}/> :
          <><p>Choose a date to see team records or select an employee for their personal calendar.</p>
            <div className="ac-team-month">
              {['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map((day) => <strong key={day}>{day}</strong>)}
              {report.days.map((day,index) => <button key={day.date} type="button" onClick={() => onRecords({ from: day.date, to: day.date })}
                style={index ? undefined : { gridColumnStart: new Date(day.date).getUTCDay() + 1 }} data-off={day.off.length > 0} aria-current={day.date === today ? 'date' : undefined}
                aria-label={dayLabel(day.date) + ' · ' + day.present + ' present · ' + day.off.join(', ')}>
                {index + 1}<small>{day.off[0] || (day.date <= today ? day.present + ' in' : '–')}</small></button>)}
            </div></> :
          <div><h3>Hours worked by day</h3><p>Select a bar to see records for that day.</p>
            <div className="ac-chart">{report.days.map((day,index) => {
              const label = dayLabel(day.date) + ' · ' + formatMinutes(day.minutes);
              return <button key={day.date} title={label} aria-label={label} type="button" onClick={() => onRecords({ from: day.date, to: day.date, employee })}>
                <span style={{ height: Math.max(3, 100 * day.minutes / peak) + '%', opacity: day.minutes ? 1 : .3 }}/>
                <small>{index % 5 === 0 ? index + 1 : ''}</small></button>;
            })}</div></div>}
        <div className="attendance-actions">
          <button type="button" className="att-quiet" onClick={() => onRecords(filters)}>View records <ArrowUpRight size={15}/></button>
          <a className="att-quiet" href={base + '/attendance/admin/export?' + new URLSearchParams(filters)}><Download size={15}/>CSV</a>
          <button type="button" className="att-quiet" disabled={busy} onClick={() => onExport(filters)}><FileSpreadsheet size={15}/>Excel</button>
        </div>
      </>}
    </section>
    {tab === 'Overview' && <section className="att-panel att-stack"><h2>Upcoming holidays</h2><HolidayList events={overview?.upcoming || []} today={today} compact/></section>}
  </>;
}
