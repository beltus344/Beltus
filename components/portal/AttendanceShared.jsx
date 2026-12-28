'use client';

import { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import { Clock3, ImageOff, MapPin, Maximize2, X } from 'lucide-react';
import { apiRequest } from '@/lib/api/client';
import PortalAlert from './PortalAlert';

export const submitJson = (path, body) => apiRequest(path, { method: 'POST', body: JSON.stringify(body) });
const apiBase = (process.env.NEXT_PUBLIC_CRM_API_URL || '/api/v1').replace(/\/$/, '');
export const currentMonth = (zone) => new Intl.DateTimeFormat('sv-SE', { timeZone: zone, year: 'numeric', month: '2-digit' }).format(new Date());

export function attendanceError(error) {
  return error.fields?.[0]?.message || error.message;
}

export function formatTime(value, timezone) {
  return value ? new Intl.DateTimeFormat('en-IN', { timeZone: timezone, dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)) : '—';
}

export function formatMinutes(minutes) {
  return minutes == null ? '—' : `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}

export function AttendancePhoto({ record, scope = 'me', name, large = false }) {
  const dialog = useRef(null);
  const [open, setOpen] = useState(false);
  const [thumbnailFailed, setThumbnailFailed] = useState(false);
  const [photoFailed, setPhotoFailed] = useState(false);
  if (!record?.checkInPhotoAt) return null;
  const src = `${apiBase}/attendance/${scope}/records/${record.id}/photo`;
  const time = formatTime(record.checkInPhotoAt, record.timezone);
  const label = `Login photo${name ? ' for ' + name : ''} · ${time}`;
  return <>
    <button type="button" className={`attendance-photo${large ? ' attendance-photo-large' : ''}`}
      aria-label={`View ${label}`} title="View login photo" aria-haspopup="dialog"
      onClick={() => { setPhotoFailed(false); setOpen(true); dialog.current.showModal(); }}>
      {thumbnailFailed ? <ImageOff size={20} aria-hidden="true" />
        : <Image unoptimized crossOrigin="use-credentials" src={src + '?size=thumbnail'} width={160} height={160}
          alt="" onError={() => setThumbnailFailed(true)} />}
      <Maximize2 className="attendance-enlarge" size={18} aria-hidden="true" />
    </button>
    <dialog ref={dialog} className="attendance-photo-dialog" aria-label={label} onClose={() => setOpen(false)}>
      <div className="attendance-toolbar">
        <div><strong>{name || 'Login photo'}</strong><p>{time}</p></div>
        <button type="button" aria-label="Close photo" className="att-quiet" onClick={() => dialog.current.close()}>
          <X size={18} aria-hidden="true" />
        </button>
      </div>
      {open && (photoFailed ? <PortalAlert title="Photo unavailable" message="Refresh attendance and try again." onDismiss={() => dialog.current.close()} />
        : <Image unoptimized crossOrigin="use-credentials" src={src} width={720} height={720}
          alt={label} onError={() => setPhotoFailed(true)} />)}
    </dialog>
  </>;
}

export function AttendanceLocationAddress({ point, recordId, action, scope = 'me', enabled }) {
  const [resolved, setResolved] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const { address, placeDistanceMetres } = point.address ? point : resolved || {};

  async function lookUp() {
    setLoading(true);
    setError('');
    try {
      const { location } = await submitJson(`/attendance/${scope}/records/${recordId}/location`, { action });
      if (location.address) setResolved(location);
      else setError('No nearby place found for the saved GPS position.');
    } catch (error) {
      setError(attendanceError(error));
    } finally {
      setLoading(false);
    }
  }

  return <div className="attendance-address">
    {address ? <><strong>{address}</strong>{placeDistanceMetres != null
      ? <small>Nearest place · {placeDistanceMetres < 1000 ? placeDistanceMetres + ' m' : (placeDistanceMetres / 1000).toFixed(1) + ' km'} away · <a href="https://www.geonames.org/" target="_blank" rel="noreferrer">GeoNames</a></small>
      : <small>Approximate address · <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a></small>}</>
      : enabled && recordId ? <button type="button" className="attendance-location" onClick={lookUp} disabled={loading}>
        {loading ? 'Looking up address…' : 'Look up address'}</button> : <small>Address unavailable</small>}
    {point.fence && <small>{point.fence.office} · {point.fence.distance} m · {point.fence.inside ? 'Inside office area' : 'Field location'}</small>}
    {error && <small role="status">{error}</small>}
  </div>;
}

export function AutomaticLogoutNotice() {
  return <div className="att-auto-logout">
    <strong><Clock3 size={14} aria-hidden="true" />Automatic logout</strong>
    <span>No location was captured.</span>
  </div>;
}

export function EmployeeLocation({ record, action, enabled }) {
  if (action === 'check-out' && record?.checkOutMethod === 'automatic-midnight') return <AutomaticLogoutNotice />;
  const point = action === 'check-in' ? record?.checkInLocation : record?.checkOutLocation;
  if (!point) return null;
  return <div className="attendance-point">
    <strong><MapPin size={15} aria-hidden="true" />{action === 'check-in' ? 'Login location' : 'Logout location'}</strong>
    <AttendanceLocationAddress key={`${record.id}:${point.capturedAt}`} point={point} recordId={record.id} action={action} enabled={enabled} />
    <small>{point.latitude.toFixed(6)}, {point.longitude.toFixed(6)} · ±{Math.ceil(point.accuracy)} m</small>
  </div>;
}

export function dayLabel(date, options = { day: 'numeric', month: 'short', year: 'numeric' }) {
  return new Date(date + 'T00:00:00Z').toLocaleDateString('en-GB', { ...options, timeZone: 'UTC' });
}

export function timeLabel(value, zone) {
  return value ? new Date(value).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: zone }) : '—';
}

export function Status({ status }) {
  return <span className="attendance-status" data-status={status}>
    {({ 'Pending Checkout': 'On shift', '—': 'No entry' })[status] || status}
  </span>;
}

export function AttendanceDialog({ title, busy = false, onClose, children }) {
  const ref = useRef(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return <dialog className="att-dialog" ref={ref} aria-label={title}
    onCancel={(event) => { event.preventDefault(); if (!busy) onClose(); }}>
    <header className="attendance-toolbar">
      <h2>{title}</h2>
      <button type="button" className="att-icon" aria-label="Close" disabled={busy} onClick={onClose}><X size={19} /></button>
    </header>
    {children}
  </dialog>;
}

export function AttendanceCalendar({ rows, month, today, admin = false, scheduleOnly = false }) {
  const [selected, setSelected] = useState('');
  const offset = new Date(month + '-01T00:00:00Z').getUTCDay();
  const day = rows.find(({ date }) => date === selected);
  const record = day?.record;
  const scope = admin ? 'admin' : 'me';
  return <div className="att-month">
    <div className="attendance-calendar" role="group" aria-label="Monthly calendar">
      {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((label) => <strong key={label}>{label}</strong>)}
      {Array.from({ length: offset }, (_, i) => <span key={i} aria-hidden="true" />)}
      {rows.slice().reverse().map(({ date, status, record, off }) => <button key={date} type="button" className="attendance-day"
        title={off?.name || status} data-status={record?.checkOutMethod === 'automatic-midnight' ? 'Automatic logout' : status === 'Half day' ? status : record?.late ? 'Late' : status} aria-current={date === today ? 'date' : undefined}
        aria-label={dayLabel(date) + ', ' + status + (record?.late && status !== 'Late' ? ', late' : '')}
        onClick={() => setSelected(date)}>
        <time dateTime={date}>{Number(date.slice(-2))}</time>
      </button>)}
    </div>
    <div className="att-legend">
      {(scheduleOnly ? ['Working day','Holiday','Weekly off'] : ['Present', 'Late', 'Absent', 'On Leave', 'Half day', 'Holiday', 'Weekly off', 'Pending Checkout', 'Automatic logout']).map((label) => <Status key={label} status={label} />)}
    </div>
    {day && <AttendanceDialog title={dayLabel(day.date, { weekday: 'short', day: 'numeric', month: 'long' })} onClose={() => setSelected('')}>
      <div className="att-stack">
        <div className="attendance-identity">
          <AttendancePhoto record={record} scope={scope} name={day.name} large />
          <div>{admin && <strong>{day.name}</strong>} <Status status={day.status} />
            {record && <p>{formatTime(record.checkInAt, record.timezone)} – {record.open ? 'On shift' : timeLabel(record.checkOutAt, record.timezone)}</p>}
            {record && !record.open && <strong>{formatMinutes(record.workingDurationMinutes)} worked</strong>}
          </div>
        </div>
        {day.off && <div className="ac-notice"><div><h3>{day.off.name}</h3><p>{day.off.type} · {day.off.paid ? 'Paid' : 'Unpaid'}</p><p>{day.off.description}</p></div></div>}
        {day.leaveType && <p>Approved leave · {day.leaveType}</p>}
        {!record && !scheduleOnly && !day.off && !day.leaveType && <p>No attendance session recorded for this date.</p>}
        {admin && record?.checkOutMethod === 'automatic-midnight' && <AutomaticLogoutNotice />}
        {!admin && <>
          <EmployeeLocation record={record} action="check-in" enabled />
          <EmployeeLocation record={record} action="check-out" enabled />
        </>}
      </div>
    </AttendanceDialog>}
  </div>;
}
