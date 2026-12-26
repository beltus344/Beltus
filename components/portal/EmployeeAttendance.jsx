'use client';

import { RefreshForm, useRefreshState } from './PortalRefresh';
import PortalAlert, { PortalLoadError } from './PortalAlert';

import { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import { Camera, Clock3, ImageOff, LogIn, LogOut, MapPin, Maximize2, X } from 'lucide-react';
import { apiRequest } from '@/lib/api/client';
import { attendancePhotoSize, checkFace, drawAttendanceFrame, getAttendancePosition } from '@/lib/attendance-browser.mjs';

const submitJson = (path, body) => apiRequest(path, { method: 'POST', body: JSON.stringify(body) });
const apiBase = (process.env.NEXT_PUBLIC_CRM_API_URL || '/api/v1').replace(/\/$/, '');
const currentMonth = (zone) => new Intl.DateTimeFormat('sv-SE', { timeZone: zone, year: 'numeric', month: '2-digit' }).format(new Date());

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
        <button type="button" aria-label="Close photo" className="crm-secondary-button" onClick={() => dialog.current.close()}>
          <X size={18} aria-hidden="true" />
        </button>
      </div>
      {open && (photoFailed ? <PortalAlert title="Photo unavailable" message="Refresh attendance and try again." onDismiss={() => dialog.current.close()} />
        : <Image unoptimized crossOrigin="use-credentials" src={src} width={720} height={720}
          alt={label} onError={() => setPhotoFailed(true)} />)}
    </dialog>
  </>;
}

export function AttendanceStats({ summary, admin }) {
  const entries = admin ? [
    ['Eligible employees', summary.total], ['Present today', summary.present], ['Absent today', summary.absent],
    ['Checked in', summary.active], ['Completed today', summary.complete], ['Late arrivals', summary.late],
    ['Early departures', summary.early], ['Missing check-out', summary.missing], ['Average hours', formatMinutes(summary.average)],
  ] : [
    ['Present days', summary.present], ['Absent days', summary.absent], ['Leave days', summary.leave],
    ['Working hours', formatMinutes(summary.minutes)], ['Average hours', formatMinutes(summary.average)],
    ['Late arrivals', summary.late], ['Early departures', summary.early],
    ['Attendance rate', summary.percentage == null ? '—' : `${summary.percentage}%`],
  ];
  return <dl className="attendance-stats" data-admin={admin}>{entries.map(([label, value]) =>
    <div key={label} className="crm-panel"><dt>{label}</dt><dd>{value}</dd></div>
  )}</dl>;
}

export function AttendanceCalendar({ rows, month }) {
  const offset = new Date(`${month}-01T00:00:00Z`).getUTCDay();
  return <div className="attendance-calendar" aria-label="Monthly calendar">
    {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((day) => <strong key={day}>{day}</strong>)}
    {Array.from({ length: offset }, (_, i) => <span key={i} aria-hidden="true" />)}
    {rows.slice().reverse().map(({ date, status, record }) => <div key={date} className="attendance-day"
      data-status={record?.late ? 'Late' : status} title={`${date} · ${status}`}>
      <time dateTime={date}>{Number(date.slice(-2))}</time>
      <small>{record?.late && status === 'Pending Checkout' ? 'Late · Open' : status}</small>
    </div>)}
  </div>;
}

function useAttendanceCapture(noticeVersion, addressLookupEnabled, onSaved) {
  const video = useRef(null);
  const stream = useRef(null);
  const detector = useRef(null);
  const generation = useRef(0);
  const [state, setState] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  function stop() {
    stream.current?.getTracks().forEach((track) => track.stop());
    stream.current = null;
  }

  useEffect(() => () => {
    generation.current += 1;
    stream.current?.getTracks().forEach((track) => track.stop());
    detector.current?.close();
    detector.current = null;
  }, []);

  async function begin(action) {
    const run = ++generation.current;
    stop();
    setBusy(true);
    setState(null);
    setError('');
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('Camera access requires a supported browser on HTTPS or localhost.');
      const { token } = await submitJson('/attendance/me/capture', { action });
      if (generation.current !== run) return;
      const camera = await navigator.mediaDevices.getUserMedia({ audio: false, video: {
        facingMode: 'user', width: { ideal: attendancePhotoSize }, height: { ideal: attendancePhotoSize }, aspectRatio: { ideal: 1 },
      } });
      if (generation.current !== run) {
        camera.getTracks().forEach((track) => track.stop());
        return;
      }
      stream.current = camera;
      setState({ action, token, stage: 'camera' });
    } catch (error) {
      if (generation.current === run) setError(error.name === 'NotAllowedError'
        ? 'Camera permission was denied. Enable the camera and try again, or request an attendance exception.'
        : attendanceError(error));
    } finally {
      if (generation.current === run) setBusy(false);
    }
  }

  useEffect(() => {
    if (state?.stage === 'camera' && video.current && stream.current) video.current.srcObject = stream.current;
  }, [state?.stage]);

  async function locate(capture, run) {
    try {
      const location = await getAttendancePosition(navigator.geolocation);
      if (generation.current !== run) return;
      const { action, token, photo } = capture;
      setState({ action, token, photo, location, stage: 'review', lookingUpAddress: addressLookupEnabled });
      if (addressLookupEnabled) {
        const updateAddress = (address) => {
          if (generation.current === run) setState((current) => current?.location === location
            ? { ...current, address, lookingUpAddress: false } : current);
        };
        void submitJson('/attendance/me/location-preview', { action, token, noticeVersion, faceDetected: true, location })
          .then(({ address }) => updateAddress(address))
          .catch(() => updateAddress(null));
      }
    } catch (error) {
      if (generation.current === run) {
        setState({ ...capture, stage: 'gps' });
        setError(error.message);
      }
    }
  }

  async function capturePhoto() {
    const run = generation.current;
    const camera = video.current;
    if (!camera?.videoWidth || !camera.videoHeight) return setError('Wait for the camera preview to appear.');
    const frame = document.createElement('canvas');
    setError('');
    setBusy(true);
    try {
      drawAttendanceFrame(camera, frame);
      if (!detector.current) {
        const { FaceDetector, FilesetResolver } = await import('@mediapipe/tasks-vision');
        const vision = await FilesetResolver.forVisionTasks('/api/attendance-vision');
        const instance = await FaceDetector.createFromOptions({ ...vision, wasmLoaderPath: `${vision.wasmLoaderPath}?v=2` }, {
          baseOptions: { modelAssetPath: '/attendance/blaze-face-short-range-v1.tflite' },
          runningMode: 'IMAGE', minDetectionConfidence: 0.6,
        });
        if (generation.current !== run) { instance.close(); return; }
        detector.current = instance;
      }
      checkFace(detector.current.detect(frame).detections, frame.width, frame.height);
      const photo = state.action === 'check-in' ? frame.toDataURL('image/jpeg', 0.88) : undefined;
      const capture = { ...state, photo, stage: 'gps' };
      stop();
      setState(capture);
      await locate(capture, run);
    } catch (error) {
      if (generation.current === run) setError(error.message || 'The face detector could not load. Try again or request an attendance exception.');
    } finally {
      frame.width = 0;
      if (generation.current === run) setBusy(false);
    }
  }

  async function submit() {
    const { action, token, location, photo } = state;
    setBusy(true);
    setError('');
    try {
      const { record } = await submitJson(`/attendance/me/${action}`, {
        token, faceDetected: true, noticeVersion, location,
        ...(action === 'check-in' && { photo: photo.split(',')[1] }),
      });
      setState(null);
      onSaved(record);
    } catch (error) {
      setError(attendanceError(error));
    } finally {
      setBusy(false);
    }
  }

  return {
    video, state, error, busy, begin, capturePhoto, submit,
    dismissError: () => setError(''),
    async retryLocation() {
      setBusy(true);
      setError('');
      const run = generation.current;
      await locate(state, run);
      if (generation.current === run) setBusy(false);
    },
    cancel() { generation.current += 1; stop(); setState(null); setBusy(false); setError(''); },
  };
}

export function AttendanceLocationAddress({ point, recordId, action, scope = 'me', enabled }) {
  const [resolved, setResolved] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const address = point.address || resolved;

  async function lookUp() {
    setLoading(true);
    setError('');
    try {
      const { location } = await submitJson(`/attendance/${scope}/records/${recordId}/location`, { action });
      if (location.address) setResolved(location.address);
      else setError('Address unavailable. The saved GPS position is shown below.');
    } catch (error) {
      setError(attendanceError(error));
    } finally {
      setLoading(false);
    }
  }

  return <div className="attendance-address">
    {address ? <><strong>{address}</strong><small>Approximate address · <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a></small></>
      : enabled && recordId ? <button type="button" className="attendance-location" onClick={lookUp} disabled={loading}>
        {loading ? 'Looking up address…' : 'Look up address'}</button> : <small>Address unavailable</small>}
    {error && <small role="status">{error}</small>}
  </div>;
}

function EmployeeLocation({ record, action, enabled }) {
  const point = action === 'check-in' ? record?.checkInLocation : record?.checkOutLocation;
  if (!point) return null;
  return <div className="attendance-point">
    <strong><MapPin size={15} aria-hidden="true" />{action === 'check-in' ? 'Login location' : 'Logout location'}</strong>
    <AttendanceLocationAddress key={`${record.id}:${point.capturedAt}`} point={point} recordId={record.id} action={action} enabled={enabled} />
    <small>{point.latitude.toFixed(6)}, {point.longitude.toFixed(6)} · ±{Math.ceil(point.accuracy)} m</small>
  </div>;
}

export default function EmployeeAttendance() {
  const [month, setMonth] = useRefreshState('attendance.month', '');
  const [data, setData] = useState(null);
  const [version, setVersion] = useState(0);
  const [now, setNow] = useState(() => new Date());
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [lastSaved, setLastSaved] = useState(null);
  const [acknowledge, setAcknowledge] = useState(false);
  const [requesting, setRequesting] = useState(false);
  const reportRequest = useRef(null);
  const capture = useAttendanceCapture(data?.noticeVersion, data?.addressLookupEnabled, (record) => {
    reportRequest.current?.abort();
    setAcknowledge(false);
    setMessage('');
    setError('');
    setLastSaved(record);
    setData((current) => ({ ...current, active: record.open ? record : null, today: record }));
    setVersion((version) => version + 1);
  });
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    reportRequest.current = controller;
    let pending = false;
    async function refresh(background = false) {
      if (pending) return;
      pending = true;
      try {
        const report = await apiRequest(`/attendance/me${month ? '?month=' + month : ''}`, { signal: controller.signal });
        if (!controller.signal.aborted) {
          setData(report);
          if (!background) setError('');
        }
      } catch (error) {
        if (!background && !controller.signal.aborted) setError(attendanceError(error));
      } finally {
        pending = false;
      }
    }
    const refreshVisible = () => { if (!document.hidden) void refresh(true); };
    void refresh();
    window.addEventListener('focus', refreshVisible);
    const timer = setInterval(refreshVisible, 30000);
    return () => {
      controller.abort();
      window.removeEventListener('focus', refreshVisible);
      clearInterval(timer);
    };
  }, [month, version]);

  async function requestException(event) {
    event.preventDefault();
    const form = event.currentTarget;
    setRequesting(true);
    setError('');
    try {
      await submitJson('/attendance/me/exceptions', Object.fromEntries(new FormData(form)));
      form.reset();
      setMessage('Your request was sent for review.');
      setVersion((version) => version + 1);
    } catch (error) { setError(attendanceError(error)); }
    finally { setRequesting(false); }
  }

  const zone = data?.policy.timezone || 'Asia/Kolkata';
  const reportMonth = month || currentMonth(zone);
  const record = data?.active || data?.today;
  const confirmed = !capture.state && lastSaved && record?.id === lastSaved.id && record.open === lastSaved.open;
  const elapsed = record?.open ? Math.max(0, Math.floor((now - new Date(record.checkInAt)) / 60000)) : null;
  return <div className="attendance-workspace">
    <div className="crm-page-heading"><div><h1>My Attendance</h1><p>{formatTime(now, zone)} · {zone}</p></div></div>
    {data ? <PortalAlert message={error} title="Attendance error" onDismiss={() => setError('')} />
      : error && <PortalLoadError title="Attendance unavailable" message={error}
          onRetry={() => { setError(''); setVersion((current) => current + 1); }} />}
    <PortalAlert message={message} tone="success" title="Request submitted" onDismiss={() => setMessage('')} />
    {confirmed && <PortalAlert tone="success" title="Attendance updated"
      message={record.open ? 'Login recorded.' : 'Logout recorded.'} onDismiss={() => setLastSaved(null)} />}
    {!data && !error && <p role="status">Loading attendance…</p>}
    {data && <>
      <section className="crm-panel attendance-panel">
        <div className="attendance-toolbar">
          <h2>Attendance · {record?.attendanceDate || data.businessDate}</h2>
          <span className="attendance-status" data-status={data.active ? 'Active' : data.today ? 'Complete' : 'Ready'}>
            {data.active ? 'Logged in' : data.today ? 'Logged out' : 'Ready to log in'}
          </span>
        </div>
        {record && <div className="attendance-session-summary">
          <AttendancePhoto key={record.id} record={record} large />
          <dl className="attendance-session">
            <div><dt><LogIn size={15} aria-hidden="true" />Login</dt><dd>{formatTime(record.checkInAt, record.timezone || zone)}</dd></div>
            <div><dt><LogOut size={15} aria-hidden="true" />Logout</dt><dd>{formatTime(record.checkOutAt, record.timezone || zone)}</dd></div>
            <div><dt><Clock3 size={15} aria-hidden="true" />{record.open ? 'Elapsed time' : 'Working duration'}</dt><dd>{formatMinutes(elapsed ?? record.workingDurationMinutes)}</dd></div>
          </dl>
        </div>}
        {(record?.checkInLocation || record?.checkOutLocation) && <div className="attendance-session">
          <EmployeeLocation record={record} action="check-in" enabled={data.addressLookupEnabled} />
          <EmployeeLocation record={record} action="check-out" enabled={data.addressLookupEnabled} />
        </div>}
        {!capture.state && !record?.checkOutAt && <div className="attendance-capture">
          <label className="attendance-checkbox"><input type="checkbox" checked={acknowledge} onChange={(event) => setAcknowledge(event.target.checked)} />
            <span>{data.active ? 'I agree to a camera check and location capture for logout.'
              : 'I agree to save my login photo and location with my attendance.'}</span></label>
          <p>{data.active ? 'Your browser checks for one face and discards the logout image.'
            : 'Your browser checks for one face. You and authorized attendance managers can view the saved photo for as long as the record is kept.'}
            {' '}Beltus uses GPS to estimate your address and keeps location details for up to {data.policy.locationRetentionDays} days. GPS can be inaccurate or spoofed.</p>
          <div className="attendance-actions attendance-clock-actions">
            <button className="crm-primary-button" type="button" disabled={!acknowledge || capture.busy || Boolean(data.active || data.today)}
              onClick={() => capture.begin('check-in')}><LogIn size={17} aria-hidden="true" />Log in</button>
            <button className="crm-primary-button" type="button" disabled={!acknowledge || capture.busy || !data.active}
              onClick={() => capture.begin('check-out')}><LogOut size={17} aria-hidden="true" />Logout</button>
          </div>
        </div>}
        {capture.state?.stage === 'camera' && <div className="attendance-capture">
          <video ref={capture.video} autoPlay playsInline muted aria-label="Camera preview" />
          <p>Center your face inside the square. Keep your entire face in view.</p>
          <button className="crm-primary-button" type="button" disabled={capture.busy} onClick={capture.capturePhoto}>
            <Camera size={17} aria-hidden="true" />{capture.busy ? 'Checking photo…' : 'Capture photo'}
          </button>
        </div>}
        {['gps', 'review'].includes(capture.state?.stage) && <div className="attendance-capture">
          <div className="attendance-review">
            {capture.state.photo && <Image unoptimized src={capture.state.photo} alt="Your login photo preview" width={720} height={720} />}
            {capture.state.stage === 'gps' ? <p role="status">{capture.busy ? 'One face detected. Waiting for GPS…' : 'Retry GPS to continue.'}</p>
              : <div>
                <h3 role="status">{capture.state.photo ? 'Review your photo and location' : 'Review your logout location'}</h3>
                {capture.state.address ? <AttendanceLocationAddress point={{ address: capture.state.address }} />
                  : <p>{capture.state.lookingUpAddress ? 'Looking up address…' : 'No street match for this GPS position'}</p>}
                <dl className="attendance-session">
                  <div><dt>Latitude</dt><dd>{capture.state.location.latitude.toFixed(6)}</dd></div>
                  <div><dt>Longitude</dt><dd>{capture.state.location.longitude.toFixed(6)}</dd></div>
                  <div><dt>Accuracy</dt><dd>±{Math.ceil(capture.state.location.accuracy)} m</dd></div>
                </dl>
              </div>}
          </div>
          <div className="attendance-actions">
            {capture.state.stage === 'review' && <button className="crm-primary-button" type="button" disabled={capture.busy} onClick={capture.submit}>
              {capture.state.action === 'check-in' ? 'Log in' : 'Logout'}
            </button>}
            <button className="crm-secondary-button" type="button" disabled={capture.busy} onClick={() => capture.begin(capture.state.action)}>Retake photo</button>
            <button className="crm-secondary-button" type="button" disabled={capture.busy} onClick={capture.retryLocation}>{capture.state.stage === 'gps' ? 'Retry GPS' : 'Refresh GPS'}</button>
          </div>
        </div>}
        <PortalAlert message={capture.error} title="Attendance capture" onDismiss={capture.dismissError} />
        {capture.state && <button className="crm-secondary-button" type="button" disabled={capture.busy} onClick={capture.cancel}>Cancel capture</button>}
      </section>
      <section className="crm-panel attendance-panel">
        <div className="attendance-toolbar">
          <h2>Monthly attendance</h2>
          <div className="attendance-actions">
            <label>Month <input type="month" value={reportMonth} onChange={(event) => setMonth(event.target.value)} /></label>
            <a className="crm-secondary-button" href={`${apiBase}/attendance/me/export?month=${reportMonth}&format=csv`}>CSV</a>
            <a className="crm-secondary-button" href={`${apiBase}/attendance/me/export?month=${reportMonth}&format=pdf`}>PDF</a>
          </div>
        </div>
        <AttendanceStats summary={data.summary} />
        <AttendanceCalendar rows={data.rows} month={data.rows.at(-1)?.date.slice(0, 7) || reportMonth} />
        <h3>Attendance history</h3>
        {data.rows.some(({ record }) => record) ? <ul className="attendance-history">
          {data.rows.filter(({ record }) => record).map(({ date, status, record }) => <li key={record.id} className="attendance-history-row">
            <div className="attendance-identity">
              <AttendancePhoto record={record} />
              <div><strong>{date}{!record.open && ` · ${formatMinutes(record.workingDurationMinutes)}`}</strong>
                <small>{formatTime(record.checkInAt, record.timezone)}{record.checkOutAt && ` → ${formatTime(record.checkOutAt, record.timezone)}`}</small>
                <span className="attendance-status" data-status={status}>{status}</span>
              </div>
            </div>
            <EmployeeLocation record={record} action="check-in" enabled={data.addressLookupEnabled} />
            <EmployeeLocation record={record} action="check-out" enabled={data.addressLookupEnabled} />
          </li>)}
        </ul> : <p>No check-ins this month.</p>}
      </section>
      <section className="crm-panel attendance-panel">
        <h2>Attendance requests</h2>
        {data.policy.exceptionsEnabled && <RefreshForm draftKey="attendance.request" className="attendance-form" onSubmit={requestException}>
          <label>Date<input required type="date" name="attendanceDate" defaultValue={data.businessDate} /></label>
          <label>Request<select name="kind"><option value="check-in">Missed check-in</option><option value="check-out">Missed check-out</option><option value="leave">Leave</option></select></label>
          <label className="attendance-wide">Reason<textarea name="reason" required minLength={3} maxLength={300} rows={2} /></label>
          <div className="attendance-wide"><button className="crm-primary-button" type="submit" disabled={requesting}>Request review</button></div>
        </RefreshForm>}
        {data.requests.length > 0 && <ul className="attendance-history">{data.requests.map((request) => <li key={request._id}>
          <strong>{request.attendanceDate} · {request.kind}</strong><span>{request.status}</span></li>)}</ul>}
      </section>
    </>}
  </div>;
}
