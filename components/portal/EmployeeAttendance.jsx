'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import Image from 'next/image';
import { HolidayList, HolidayNotice } from './AttendanceHolidays';
import { CalendarDays, Palmtree, Camera, Check, ChevronLeft, ChevronRight, Clock3, Download, History, Inbox,
  LoaderCircle, LocateFixed, LockKeyhole, LogIn, LogOut, MapPin, RefreshCw, RotateCcw, ShieldCheck } from 'lucide-react';
import { RefreshForm, useRefreshState } from './PortalRefresh';
import PortalAlert, { PortalLoadError } from './PortalAlert';
import { AttendanceCalendar, AttendanceDialog, AttendanceLocationAddress, AttendancePhoto, EmployeeLocation, Status,
  attendanceError, currentMonth, dayLabel, formatMinutes, submitJson, timeLabel } from './AttendanceShared';
import { apiRequest } from '@/lib/api/client';
import { attendancePhotoSize, canConfirmAttendance, checkFace, drawAttendanceFrame, getAttendancePosition } from '@/lib/attendance-browser.mjs';

const apiBase = (process.env.NEXT_PUBLIC_CRM_API_URL || '/api/v1').replace(/\/$/, '');

function useAttendanceCapture(noticeVersion, onSaved) {
  const video = useRef(null);
  const stream = useRef(null);
  const detector = useRef(null);
  const generation = useRef(0);
  const [state, setState] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const preview = useRef(null);

  function stop() {
    stream.current?.getTracks().forEach((track) => track.stop());
    stream.current = null;
  }

  useEffect(() => () => {
    generation.current += 1;
    preview.current?.abort();
    stream.current?.getTracks().forEach((track) => track.stop());
    detector.current?.close();
    detector.current = null;
  }, []);

  async function begin(action) {
    const run = ++generation.current;
    preview.current?.abort();
    stop();
    setBusy(true);
    setState({ action, stage: 'starting' });
    setError('');
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('Camera access requires a supported browser on HTTPS or localhost.');
      const started = Date.now();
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
      setState({ action, token, stage: 'camera', expires: started + 300000 });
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

  async function locate({ action, token, photo, expires }, run) {
    // Never carry the previous position or approval into a new attempt.
    const capture = { action, token, photo, expires };
    setState({ ...capture, stage: 'gps' });
    let location;
    try {
      location = await getAttendancePosition(navigator.geolocation);
      if (generation.current !== run) return;
      setState({ ...capture, location, stage: 'lookup' });
      const controller = new AbortController();
      preview.current = controller;
      const timer = setTimeout(() => controller.abort(), 12000);
      let result;
      try {
        result = await apiRequest('/attendance/me/location-preview', {
          method: 'POST', signal: controller.signal, body: { action, token, noticeVersion, faceDetected: true, location },
        });
      } finally {
        clearTimeout(timer);
      }
      if (generation.current !== run) return;
      const { address, reviewToken, placeDistanceMetres } = result;
      if (action === 'check-in' && (!address?.trim() || !reviewToken)) {
        throw new Error('A place name is required. Enable precise location and retry GPS.');
      }
      setState({ ...capture, fence: result.fence, location, address, reviewToken, placeDistanceMetres, stage: 'review' });
    } catch (error) {
      if (generation.current !== run) return;
      // Logout can still use a valid GPS fix if address lookup alone failed.
      if (action === 'check-out' && location && !error.status) {
        setState({ ...capture, location, stage: 'review' });
        return;
      }
      setState({ ...capture, location, stage: 'retry' });
      setError(location && !error.status && error.code === 'API_UNREACHABLE'
        ? 'Couldn’t load your location. Check your connection and retry GPS.' : attendanceError(error));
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
      await locate(capture, run);
    } catch (error) {
      if (generation.current === run) setError(error.message || 'The face detector could not load. Try again or request an attendance exception.');
    } finally {
      frame.width = 0;
      if (generation.current === run) setBusy(false);
    }
  }

  async function submit() {
    if (busy || saving || !canConfirmAttendance(state) || Date.now() >= state.expires) return;
    const { action, token, location, photo, reviewToken } = state;
    setSaving(true);
    setError('');
    try {
      const { record } = await submitJson(`/attendance/me/${action}`, {
        token: reviewToken || token, faceDetected: true, noticeVersion, location,
        ...(action === 'check-in' && { photo: photo.split(',')[1] }),
      });
      setState(null);
      onSaved(record);
    } catch (error) {
      if (error.status === 422) setState({ ...state, reviewToken: undefined, stage: 'retry' });
      setError(attendanceError(error));
    } finally {
      setSaving(false);
    }
  }

  return {
    video, state, error, busy, saving, begin, capturePhoto, submit,
    async retryLocation() {
      setBusy(true);
      setError('');
      const run = generation.current;
      await locate(state, run);
      if (generation.current === run) setBusy(false);
    },
    cancel() { generation.current += 1; preview.current?.abort(); stop(); setState(null); setBusy(false); setError(''); },
  };
}

export default function EmployeeAttendance() {
  const [month, setMonth] = useRefreshState('attendance.month', '');
  const [tab, setTab] = useRefreshState('attendance.personalTab', 'Calendar');
  const [data, setData] = useState(null);
  const [loadingMonth, setLoadingMonth] = useState(false);
  const [version, setVersion] = useState(0);
  const [now, setNow] = useState(() => new Date());
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [lastSaved, setLastSaved] = useState(null);
  const [acknowledge, setAcknowledge] = useState(false);
  const [requestKind, setRequestKind] = useRefreshState('attendance.requestKind', '');
  const [requesting, setRequesting] = useState(false);
  const reportRequest = useRef(null);
  const capture = useAttendanceCapture(data?.noticeVersion, (record) => {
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
  const autoLogoutAt = data?.active?.autoLogoutAt;
  useEffect(() => {
    if (!autoLogoutAt) return;
    const delay = Math.max(0, Date.parse(autoLogoutAt) - Date.now());
    const timer = setTimeout(() => setVersion((value) => value + 1), delay + 100);
    return () => clearTimeout(timer);
  }, [autoLogoutAt]);
  // A refresh may return after a camera was opened. Use the current capture
  // without restarting the polling interval each time its state changes.
  const applyReport = useRef(null);
  useLayoutEffect(() => {
    applyReport.current = (report) => {
      if (data && (data.businessDate !== report.businessDate || data.active?.id !== report.active?.id)) {
        setAcknowledge(false);
        if (capture.state && !capture.saving) capture.cancel();
      }
      setData(report);
    };
  });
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
          applyReport.current(report);
          if (!background) setError('');
        }
      } catch (error) {
        if (!background && !controller.signal.aborted) setError(attendanceError(error));
      } finally {
        pending = false;
        if (!controller.signal.aborted && !background) setLoadingMonth(false);
      }
    }
    const refreshVisible = () => { if (!document.hidden) void refresh(true); };
    void refresh();
    window.addEventListener('focus', refreshVisible);
    document.addEventListener('visibilitychange', refreshVisible);
    const timer = setInterval(refreshVisible, 30000);
    return () => {
      controller.abort();
      window.removeEventListener('focus', refreshVisible);
      document.removeEventListener('visibilitychange', refreshVisible);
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
      setRequestKind('');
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

  function chooseMonth(value) {
    if (value === reportMonth || !/^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(value)) return;
    setLoadingMonth(true);
    setMonth(value === currentMonth(zone) ? '' : value);
  }
  function moveMonth(delta) {
    const date = new Date(reportMonth + '-01T00:00:00Z');
    date.setUTCMonth(date.getUTCMonth() + delta);
    chooseMonth(date.toISOString().slice(0, 7));
  }
  const history = data?.rows.filter(({ record }) => record);
  const onLeave = data?.leaveToday && !['Half day', 'Unpaid half day'].includes(data.leaveToday) && !record;
  const done = Boolean(record && !record.open);
  const logout = Boolean(data?.active);
  const displayedMonth = data?.rows.at(-1)?.date.slice(0, 7) || reportMonth;
  const exportPath = apiBase + '/attendance/me/export?month=' + displayedMonth;
  return <div className="attendance-workspace">
    <header className="att-heading">
      <div><h1>My Attendance</h1>
        <p>{now.toLocaleDateString('en-GB', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', timeZone: zone })}</p></div>
      {data && <div className="att-schedule"><Clock3 size={16} />{data.policy.start} – {data.policy.end} <span>{zone}</span></div>}
    </header>
    {data ? <PortalAlert message={error} title="Attendance error" onDismiss={() => setError('')} />
      : error && <PortalLoadError title="Attendance unavailable" message={error}
          onRetry={() => { setError(''); setVersion((current) => current + 1); }} />}
    <PortalAlert message={message} tone="success" title="Request submitted" onDismiss={() => setMessage('')} />
    {confirmed && <PortalAlert tone="success" title="Attendance updated"
      message={record.open ? 'Login recorded.' : 'Logout recorded.'} onDismiss={() => setLastSaved(null)} />}
    {!data && !error && <p className="att-empty" role="status">Loading attendance…</p>}
    {data && <>
      <HolidayNotice schedule={data.schedule} today={data.businessDate}/>
      {onLeave ? <div className="att-panel att-stack"><h2>On leave today</h2><p>{data.leaveToday} leave approved · {dayLabel(data.businessDate)}</p></div> :
      <section className="att-shift att-panel">
        <div className="att-clock">
          <ShiftScene />
          <span className="att-live"><i />{logout ? 'On shift' : done ? 'Shift complete' : 'Ready to log in'}</span>
          <time>{now.toLocaleTimeString('en-US', { timeZone: zone, hour: 'numeric', minute: '2-digit', second: '2-digit', hour12: true }).split(' ')[0]}
            <small>{timeLabel(now, zone).slice(-2)}</small></time>
          <span>{record ? dayLabel(record.attendanceDate) + ' · ' + (logout ? formatMinutes(elapsed) + ' elapsed' : formatMinutes(record.workingDurationMinutes) + ' worked') : 'Local shift time'}</span>
        </div>
        <div className="att-punch">
          {record && <div className="attendance-identity">
            <AttendancePhoto key={record.id} record={record} large />
            <div className="att-times">
              <div><span><LogIn size={15} /> Login</span><strong>{timeLabel(record.checkInAt, record.timezone || zone)}</strong></div>
              <div><span><LogOut size={15} /> Logout</span><strong>{timeLabel(record.checkOutAt, record.timezone || zone)}</strong></div>
            </div>
          </div>}
          {!record && <><h2>{data.schedule?.todayOff ? 'Working on a day off?' : 'Start your shift'}</h2>
            {data.schedule?.officeOnly && <p>Attendance requires precise GPS within your office area.</p>}
            <p>Take a photo, review your current location, then confirm your login.</p></>}
          {!done && <>
            <label className="attendance-checkbox att-consent">
              <input type="checkbox" checked={acknowledge} onChange={(event) => setAcknowledge(event.target.checked)} />
              <span>{logout ? 'I agree to a camera check and location capture for logout.'
                : 'I agree to save my login photo and location with my attendance.'}</span>
            </label>
            <button className="att-primary" type="button" disabled={!acknowledge || capture.busy || capture.saving}
              onClick={() => capture.begin(logout ? 'check-out' : 'check-in')}><Camera size={18} />
              {logout ? 'Start logout' : 'Start login'}</button>
            <details className="att-privacy"><summary><ShieldCheck size={15} />How your data is used</summary>
              <p>Your browser checks for one face. You and authorized managers can view your login photo while the record is kept. Logout photos are discarded. GPS is approximate and kept for up to {data.policy.locationRetentionDays} days. Open shifts close automatically at 12:00 AM without recording a logout location.</p>
            </details>
          </>}
          {done && <p className="att-done"><Check size={18} /> Your shift has been recorded.</p>}
        </div>
        {(record?.checkInLocation || record?.checkOutLocation) && <div className="att-points">
          <EmployeeLocation record={record} action="check-in" enabled={data.addressLookupEnabled} />
          <EmployeeLocation record={record} action="check-out" enabled={data.addressLookupEnabled} />
        </div>}
      </section>}
      {capture.state && <CaptureDialog capture={capture} now={now} exceptionsEnabled={data.policy.exceptionsEnabled}
        onRequest={() => { capture.cancel(); setTab('Requests'); }} />}
      <nav className="att-tabs" aria-label="My attendance sections">
        {[['Calendar', CalendarDays], ['History', History], ['Holidays', Palmtree], ['Requests', Inbox]].map(([name, Icon]) =>
          <button type="button" key={name} aria-current={name === tab ? 'page' : undefined} onClick={() => setTab(name)}>
            <Icon size={17} />{name}</button>)}
      </nav>
      {tab === 'Holidays' && <section className="att-panel att-stack"><h2>My holidays</h2>
        <HolidayList events={data.schedule?.events || []} today={data.businessDate} employee/></section>}
      {tab !== 'Holidays' && tab !== 'Requests' && <section className="att-panel attendance-panel">
        <div className="attendance-toolbar">
          <div className="att-month-nav">
            <button className="att-icon" type="button" aria-label="Previous month" onClick={() => moveMonth(-1)}><ChevronLeft size={18} /></button>
            <input type="month" aria-label="Month" min="1000-01" max="9999-12" value={reportMonth} onChange={(event) => chooseMonth(event.target.value)} />
            <button className="att-icon" type="button" aria-label="Next month" onClick={() => moveMonth(1)}><ChevronRight size={18} /></button>
          </div>
          <div className="attendance-actions">
            <a className="att-quiet" href={exportPath + '&format=csv'}><Download size={15} />CSV</a>
            <a className="att-quiet" href={exportPath + '&format=pdf'}><Download size={15} />PDF</a>
          </div>
        </div>
        {loadingMonth ? <p className="att-empty" role="status">Loading month…</p> : tab === 'Calendar'
          ? <div className="att-month-layout">
            <div className="att-insights">
              <div className="att-rate">
                <div className="att-ring" style={{ '--rate': (data.summary.percentage || 0) + '%' }}>{data.summary.percentage == null ? '—' : data.summary.percentage + '%'}</div>
                <div><strong>Attendance rate</strong><p>{formatMinutes(data.summary.minutes)} worked</p></div>
              </div>
              {data.balance && <div className="ac-balance"><strong>{data.balance.remaining == null ? data.balance.used + ' paid days used' : data.balance.remaining + ' paid days left'}</strong>
                <p>{data.balance.credits.length} compensatory days · {data.balance.year}</p></div>}
              <dl className="att-stats">{[
                ['Present', data.summary.present], ['Absent', data.summary.absent], ['On leave', data.summary.leave],
                ['Late arrivals', data.summary.late], ['Early exits', data.summary.early], ['Daily average', formatMinutes(data.summary.average)],
              ].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
            </div>
            <AttendanceCalendar rows={data.rows} month={displayedMonth} today={data.businessDate} />
          </div>
          : history.length ? <ul className="attendance-history">
            {history.map(({ date, status, record }) => <li key={record.id} className="attendance-history-row">
              <div className="attendance-identity">
                <AttendancePhoto record={record} />
                <div><strong>{dayLabel(date)}{!record.open && ' · ' + formatMinutes(record.workingDurationMinutes)}</strong>
                  <small>{timeLabel(record.checkInAt, record.timezone)} – {timeLabel(record.checkOutAt, record.timezone)}</small>
                  <Status status={status} />
                </div>
              </div>
              <EmployeeLocation record={record} action="check-in" enabled={data.addressLookupEnabled} />
              <EmployeeLocation record={record} action="check-out" enabled={data.addressLookupEnabled} />
            </li>)}
          </ul> : <p className="att-empty">No sessions recorded this month.</p>}
      </section>}
      {tab === 'Requests' && <section className="att-panel attendance-panel">
        <h2>Attendance requests</h2>
        {data.balance && <p>Paid leave · {data.balance.remaining == null ? data.balance.used + ' used' : data.balance.remaining + ' remaining'} · {data.balance.credits.length} compensatory days available</p>}
        {data.policy.exceptionsEnabled ? <RefreshForm draftKey="attendance.request" className="attendance-form" onSubmit={requestException}>
          <label>Date<input required type="date" name="attendanceDate" defaultValue={data.businessDate} /></label>
          <label>Request<select name="kind" value={requestKind || (logout ? 'check-out' : 'check-in')} onChange={(event) => setRequestKind(event.target.value)}><option value="check-in">Missed check-in</option><option value="check-out">Missed check-out</option><option value="leave">Leave</option></select></label>
          {requestKind === 'leave' && <label className="attendance-wide">Leave type<select name="leaveType" required>
            {['Casual', 'Sick', 'Paid', 'Unpaid', 'Emergency', 'Half day', 'Unpaid half day', 'Compensatory'].map((name) =>
              <option key={name} value={name}>{name === 'Half day' ? 'Paid half day' : name}</option>)}
          </select></label>}
          <label className="attendance-wide">Reason<textarea name="reason" required minLength={3} maxLength={300} rows={3} placeholder="Explain what happened or why you need leave." /></label>
          <div className="attendance-wide"><button className="att-primary" type="submit" disabled={requesting}>Request review</button></div>
        </RefreshForm> : <p>Requests are turned off for your team.</p>}
        {data.requests.length > 0 && <ul className="attendance-history">{data.requests.map((request) => <li key={request._id}>
          <strong>{dayLabel(request.attendanceDate)} · {request.leaveType || request.kind}</strong><Status status={request.status} />{request.decision && <p>{request.decision}</p>}</li>)}</ul>}
      </section>}
    </>}
  </div>;
}

function CaptureDialog({ capture, now, exceptionsEnabled, onRequest }) {
  const { state, error, busy, saving } = capture;
  const { action, stage, location, photo } = state;
  const login = action === 'check-in';
  const camera = stage === 'camera' || stage === 'starting';
  const expired = state.expires && +now >= state.expires;
  const ready = !expired && canConfirmAttendance(state, now);
  const step = camera ? 0 : ready ? 2 : 1;
  const problem = expired ? 'Capture expired. Retake your photo to continue.'
    : error || (stage === 'review' && !ready ? 'Location expired. Refresh GPS to continue.' : '');
  return <AttendanceDialog title={login ? 'Attendance login' : 'Attendance logout'} busy={saving} onClose={capture.cancel}>
    <div className="att-stack">
      <ol className="att-steps">
        {['Photo', 'Location', 'Confirm'].map((label, i) =>
          <li key={label} data-done={i < step} aria-current={step === i ? 'step' : undefined}>
            <span>{i < step ? <Check size={14} /> : i + 1}</span>{label}</li>)}
      </ol>
      {stage === 'starting' && busy && <p role="status" className="att-wait"><LoaderCircle />Opening camera…</p>}
      {stage === 'camera' && <>
        <div className="att-camera"><video ref={capture.video} autoPlay playsInline muted aria-label="Camera preview" /></div>
        <p>Center your face in the frame. Make sure you’re the only person in view.</p>
      </>}
      {!camera && <div className="att-review">
        {photo && <Image unoptimized src={photo} width={720} height={720} alt="Your login photo preview" />}
        <div role="status" aria-live="polite">
          <h3><MapPin size={18} />Current location</h3>
          {ready ? state.address ? <AttendanceLocationAddress point={state} /> : <p>GPS position captured</p>
            : busy ? <p className="att-wait"><LoaderCircle />{location ? 'Finding a nearby place…' : 'Getting your GPS position…'}</p>
              : <p>Location required</p>}
          {location && <div className="att-coords">
            <span>{location.latitude.toFixed(6)}, {location.longitude.toFixed(6)}</span>
            <span><LocateFixed size={14} />Accuracy ±{Math.ceil(location.accuracy)} m</span>
          </div>}
        </div>
      </div>}
      {problem && <div className="att-warning" role="alert">{problem}</div>}
      {camera ? stage === 'camera' && !expired ?
        <button className="att-primary" type="button" disabled={busy} onClick={capture.capturePhoto}>
          <Camera size={18} />{busy ? 'Checking photo…' : 'Capture photo'}
        </button> : !busy && <button className="att-primary" type="button" onClick={() => capture.begin(action)}>Retry camera</button>
        : <>
          <button type="button" className="att-primary" disabled={busy || saving || !ready} onClick={capture.submit}>
            {ready ? <Check size={18} /> : <LockKeyhole size={16} />}{saving ? 'Saving…' : login ? 'Log in' : 'Logout'}
          </button>
          <div className="att-twin">
            <button className="att-quiet" type="button" disabled={saving} onClick={() => capture.begin(action)}><RotateCcw size={16} />Retake photo</button>
            <button className="att-quiet" type="button" disabled={busy || saving || expired} onClick={capture.retryLocation}>
              <RefreshCw size={15} />{stage === 'retry' ? 'Retry GPS' : 'Refresh GPS'}</button>
          </div>
        </>}
      {exceptionsEnabled && problem && <button type="button" className="att-text" disabled={saving} onClick={onRequest}>Request attendance review</button>}
    </div>
  </AttendanceDialog>;
}

function ShiftScene() {
  return <svg className="att-scene" viewBox="0 0 480 260" preserveAspectRatio="xMaxYMax slice" aria-hidden="true">
    <defs>
      <linearGradient id="att-sky" x2="0.85" y2="0.55">
        <stop stopColor="#153239" /><stop offset=".62" stopColor="#22585b" /><stop offset="1" stopColor="#9bc7b1" />
      </linearGradient>
      <linearGradient id="att-shade">
        <stop stopColor="#102f36" /><stop offset="1" stopColor="#102f36" stopOpacity="0" />
      </linearGradient>
    </defs>
    <path fill="url(#att-sky)" d="M0 0h480v260H0z" />
    <circle cx="395" cy="102" r="74" fill="#ffe4a0" opacity=".14" />
    <circle cx="395" cy="102" r="54" fill="#ffcf87" />
    <path fill="#539888" d="M0 164Q100 93 190 151T360 139T480 101V260H0Z" />
    <path fill="#357870" d="M0 170Q178 89 315 158T480 125V260H0Z" />
    <path fill="#225659" d="M0 223Q161 100 305 186Q370 223 480 153V260H0Z" />
    <path fill="#133d42" d="M0 241Q121 152 266 217T480 187V260H0Z" />
    <path fill="none" stroke="#d6eaca" strokeWidth="1.8" strokeDasharray="5 6" d="M185 265C216 168 384 254 364 162" />
    <ellipse cx="364" cy="162" rx="16" ry="5" fill="#cde4c6" opacity=".5" />
    <path fill="#ff7843" stroke="#fff4d8" strokeWidth="2" d="M364 161Q343 138 343 125a21 21 0 1 1 42 0q0 13-21 36Z" />
    <circle fill="#fff4d8" cx="364" cy="125" r="8" />
    <path d="M286 67q8-2 14 5 3-10 13-10m-6 19q6-2 10 3 2-7 9-7" fill="none" stroke="#b5d6be" strokeWidth="2" strokeLinecap="round" />
    <path fill="url(#att-shade)" d="M0 0h365v260H0z" />
  </svg>;
}
