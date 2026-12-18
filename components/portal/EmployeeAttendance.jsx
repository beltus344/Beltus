'use client';

import { useEffect, useRef, useState } from 'react';
import { apiRequest } from '@/lib/api/client';
import { checkFace, getAttendancePosition } from '@/lib/attendance-browser.mjs';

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
  return <dl className="attendance-stats">{entries.map(([label, value]) =>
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
      const camera = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: 'user', width: { ideal: 720 } } });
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
      const { action, token } = capture;
      setState({ action, token, location, stage: 'review', lookingUpAddress: addressLookupEnabled });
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
    frame.width = camera.videoWidth;
    frame.height = camera.videoHeight;
    setError('');
    setBusy(true);
    try {
      frame.getContext('2d').drawImage(camera, 0, 0);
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
      frame.width = 0;
      stop();
      setState({ ...state, stage: 'gps' });
      await locate(state, run);
    } catch (error) {
      if (generation.current === run) setError(error.message || 'The face detector could not load. Try again or request an attendance exception.');
    } finally {
      frame.width = 0;
      if (generation.current === run) setBusy(false);
    }
  }

  async function submit() {
    const { action, token, location } = state;
    setBusy(true);
    setError('');
    try {
      const { record } = await submitJson(`/attendance/me/${action}`, {
        token, faceDetected: true, noticeVersion, location,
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
  return <div>
    <strong>{action === 'check-in' ? 'Check-in location' : 'Check-out location'}</strong>
    <AttendanceLocationAddress key={`${record.id}:${point.capturedAt}`} point={point} recordId={record.id} action={action} enabled={enabled} />
    <small>{point.latitude.toFixed(6)}, {point.longitude.toFixed(6)} · ±{Math.ceil(point.accuracy)} m</small>
  </div>;
}

export default function EmployeeAttendance() {
  const [month, setMonth] = useState('');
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
    {error && <p role="alert" className="crm-blog-error">{error}</p>}
    {message && <p role="status" className="crm-employee-notice">{message}</p>}
    {confirmed && <p role="status" className="crm-employee-notice">{record.open ? 'Check-in recorded.' : 'Check-out recorded.'}</p>}
    {!data && !error && <p role="status">Loading attendance…</p>}
    {data && <>
      <section className="crm-panel attendance-panel">
        <h2>{data.active ? 'Checked in' : data.today ? 'Checked out' : 'Ready to check in'}</h2>
        <p>Attendance date {record?.attendanceDate || data.businessDate}</p>
        <dl className="attendance-session">
          <div><dt>Check-in</dt><dd>{record?.checkInAt ? formatTime(record.checkInAt, record.timezone || zone) : 'Awaiting check-in'}</dd></div>
          <div><dt>Check-out</dt><dd>{record?.checkOutAt ? formatTime(record.checkOutAt, record.timezone || zone) : 'Awaiting check-out'}</dd></div>
          <div><dt>{record?.open ? 'Elapsed time' : 'Working duration'}</dt><dd>{formatMinutes(elapsed ?? record?.workingDurationMinutes)}</dd></div>
        </dl>
        {(record?.checkInLocation || record?.checkOutLocation) && <div className="attendance-session">
          <EmployeeLocation record={record} action="check-in" enabled={data.addressLookupEnabled} />
          <EmployeeLocation record={record} action="check-out" enabled={data.addressLookupEnabled} />
        </div>}
        {!capture.state && <div className="attendance-capture">
          <label className="attendance-checkbox"><input type="checkbox" checked={acknowledge} onChange={(event) => setAcknowledge(event.target.checked)} />
            <span>I agree to use the camera and location for this attendance action.</span></label>
          <p>The browser checks the image for one face and discards it. Only attendance details and coordinates are sent. Beltus looks up an approximate location from your GPS coordinates. Location details are kept for up to {data.policy.locationRetentionDays} days. Browser location can be inaccurate or spoofed.</p>
          <div className="attendance-actions">
            <button className="crm-primary-button" type="button" disabled={!acknowledge || capture.busy || Boolean(data.active || data.today)}
              onClick={() => capture.begin('check-in')}>Check in</button>
            <button className="crm-primary-button" type="button" disabled={!acknowledge || capture.busy || !data.active}
              onClick={() => capture.begin('check-out')}>Check out</button>
          </div>
        </div>}
        {capture.state?.stage === 'camera' && <div className="attendance-capture">
          <video ref={capture.video} autoPlay playsInline muted aria-label="Camera preview" />
          <p>Position one face fully inside the camera frame.</p>
          <button className="crm-primary-button" type="button" disabled={capture.busy} onClick={capture.capturePhoto}>Capture photo</button>
        </div>}
        {capture.state?.stage === 'gps' && <div className="attendance-capture"><p role="status">One face detected. Waiting for GPS.</p>
          <button className="crm-secondary-button" type="button" disabled={capture.busy} onClick={capture.retryLocation}>Retry GPS</button>
        </div>}
        {capture.state?.stage === 'review' && <div className="attendance-capture">
          <p role="status">One face detected. GPS received. Confirm {capture.state.action} to save attendance.</p>
          <dl className="attendance-session">
            <div><dt>Location</dt><dd>
              {capture.state.address ? <AttendanceLocationAddress point={{ address: capture.state.address }} />
                : capture.state.lookingUpAddress ? 'Looking up address…'
                  : 'No street match for this GPS position'}
            </dd></div>
            <div><dt>Latitude</dt><dd>{capture.state.location.latitude.toFixed(6)}</dd></div>
            <div><dt>Longitude</dt><dd>{capture.state.location.longitude.toFixed(6)}</dd></div>
            <div><dt>Accuracy</dt><dd>{Math.ceil(capture.state.location.accuracy)} m</dd></div>
          </dl>
          <div className="attendance-actions">
            <button className="crm-primary-button" type="button" disabled={capture.busy} onClick={capture.submit}>Confirm {capture.state.action}</button>
            <button className="crm-secondary-button" type="button" disabled={capture.busy} onClick={() => capture.begin(capture.state.action)}>Retake photo</button>
            <button className="crm-secondary-button" type="button" disabled={capture.busy} onClick={capture.retryLocation}>Refresh GPS</button>
          </div>
        </div>}
        {capture.error && <p role="alert" className="crm-blog-error">{capture.error}</p>}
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
          {data.rows.filter(({ record }) => record).map(({ date, status, record }) => <li key={date}>
            <strong>{date} · {status}</strong><span>{formatTime(record.checkInAt, record.timezone)} → {formatTime(record.checkOutAt, record.timezone)}</span>
            <span>{formatMinutes(record.workingDurationMinutes)}</span>
            <EmployeeLocation record={record} action="check-in" enabled={data.addressLookupEnabled} />
            <EmployeeLocation record={record} action="check-out" enabled={data.addressLookupEnabled} />
          </li>)}
        </ul> : <p>No check-ins this month.</p>}
      </section>
      <section className="crm-panel attendance-panel">
        <h2>Attendance requests</h2>
        {data.policy.exceptionsEnabled && <form className="attendance-form" onSubmit={requestException}>
          <label>Date<input required type="date" name="attendanceDate" defaultValue={data.businessDate} /></label>
          <label>Request<select name="kind"><option value="check-in">Missed check-in</option><option value="check-out">Missed check-out</option><option value="leave">Leave</option></select></label>
          <label className="attendance-wide">Reason<textarea name="reason" required minLength={3} maxLength={300} rows={2} /></label>
          <div className="attendance-wide"><button className="crm-primary-button" type="submit" disabled={requesting}>Request review</button></div>
        </form>}
        {data.requests.length > 0 && <ul className="attendance-history">{data.requests.map((request) => <li key={request._id}>
          <strong>{request.attendanceDate} · {request.kind}</strong><span>{request.status}</span></li>)}</ul>}
      </section>
    </>}
  </div>;
}
