'use client';

import 'leaflet/dist/leaflet.css';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Building2, LocateFixed, MapPin, PenLine, Plus, Trash2 } from 'lucide-react';
import { AttendanceDialog, attendanceError } from './AttendanceShared';
import { useRefreshState } from './PortalRefresh';
import { Holidays } from './AttendanceHolidays';
import { apiRequest } from '@/lib/api/client';

const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const toggle = (list, value) => list.includes(value) ? list.filter((item) => item !== value) : [...list, value];
const check = (label, checked, change) => <label className="attendance-checkbox" key={label}>
  <input type="checkbox" checked={checked} onChange={change}/>{label}</label>;

function OfficeMap({ item, change }) {
  const target = useRef(null);
  const map = useRef(null);
  const [error, setError] = useState('');
  const [load, setLoad] = useState(false);
  const [ready, setReady] = useState(false);
  const { latitude, longitude, radius } = item;
  useEffect(() => {
    if (!load) return;
    let cancelled = false;
    import('leaflet').then(({ default: L }) => {
      if (cancelled) return;
      const view = L.map(target.current).setView([22.5726, 88.3639], 12);
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      }).on('tileerror', () => {
        if (!cancelled) setError('Some map tiles could not load. Check your connection or enter coordinates directly.');
      }).addTo(view);
      const circle = L.circle([0, 0], { color: '#12685f', fillOpacity: .24, radius: 100 }).addTo(view);
      const pin = L.circleMarker([0, 0], { color: '#fff', fillColor: '#c34c20', fillOpacity: 1, radius: 8 }).addTo(view);
      view.on('click', ({ latlng }) => change({ latitude: latlng.lat.toFixed(6), longitude: latlng.wrap().lng.toFixed(6) }));
      map.current = { view, circle, pin };
      setReady(true);
    }).catch(() => setError('Map unavailable. Enter coordinates directly.'));
    return () => { cancelled = true; map.current?.view.remove(); map.current = null; };
  }, [change, load]);
  useEffect(() => {
    if (!ready || !map.current || latitude === '' || longitude === '' || Math.abs(latitude) > 85 || Math.abs(longitude) > 180) return;
    const coords = [Number(latitude), Number(longitude)];
    const { view, circle, pin } = map.current;
    circle.setLatLng(coords).setRadius(Number(radius) || 100);
    pin.setLatLng(coords);
    view.fitBounds(circle.getBounds(), { padding: [24,24], maxZoom: 18, animate: false });
  }, [latitude, longitude, radius, ready]);
  return <div className="attendance-wide att-stack">
    <div className="attendance-actions">
      {!load && <button type="button" className="att-quiet" onClick={() => setLoad(true)}><MapPin size={16}/>Load OpenStreetMap</button>}
      <button type="button" className="att-quiet" onClick={() => {
        if (!navigator.geolocation) return setError('GPS unavailable. Enter coordinates directly.');
        setError('');
        navigator.geolocation.getCurrentPosition(({ coords }) => change({ latitude: coords.latitude.toFixed(6), longitude: coords.longitude.toFixed(6) }),
          () => setError('Allow location access or select the office on the map.'), { enableHighAccuracy: true, timeout: 15000 });
      }}><LocateFixed size={16}/>Use my location</button></div>
    {load && <><p>Tap the map to position the office. The circle shows the allowed area.</p><div ref={target} className="ac-map" /></>}
    {error && <p role="alert">{error}</p>}
  </div>;
}

function Offices({ plan, teams, save, busy, readOnly }) {
  const [draft, setDraft] = useRefreshState('attendance.office', null);
  const [error, setError] = useState('');
  const item = draft?.item;
  const change = useCallback((fields) => setDraft((prev) => prev && ({ ...prev, item: { ...prev.item, ...fields } })), [setDraft]);
  const open = (action, value = null) => { setError(''); setDraft({ action, item: value, revision: plan.revision }); };
  const submit = async (e) => {
    e.preventDefault();
    if (draft.revision !== plan.revision) return setError('Office settings changed. Reopen the form.');
    const offices = plan.offices.filter((entry) => entry.id !== item.id);
    if (draft.action !== 'Remove office') offices.push({ ...item, radius: Number(item.radius), latitude: Number(item.latitude), longitude: Number(item.longitude) });
    try { await save({ offices }); setDraft(null); } catch (err) { setError(attendanceError(err)); }
  };
  return <div className="att-stack">
    <section className="att-panel att-stack">
      <div className="attendance-toolbar"><div><h2>Office &amp; geofence</h2><p>{plan.offices.length} locations · Restrictions {plan.enabled ? 'enabled' : 'off'}</p></div>
        {!readOnly && <button type="button" className="att-primary" onClick={() => open('Add office', {
          id: crypto.randomUUID(), name: '', address: '', latitude: '', longitude: '', radius: 100, department: '',
        })}><Plus size={17}/>Add office</button>}</div>
      {!plan.offices.length && <p className="att-empty">Add an office address and select its location to set a permitted radius.</p>}
      <ul className="ac-list">{plan.offices.map((office) => <li key={office.id}>
        <span className="ac-illustration"><Building2 size={22}/></span>
        <div className="ac-title"><strong>{office.name} · {office.radius} m</strong><p>{office.department || 'All departments'} · {office.address}</p>
          <a className="att-text" target="_blank" rel="noreferrer" href={'https://www.openstreetmap.org/?mlat=' + office.latitude + '&mlon=' + office.longitude + '#map=17/' + office.latitude + '/' + office.longitude}>
            {office.latitude}, {office.longitude}</a></div>
        {!readOnly && <div className="attendance-actions">
          <button type="button" className="att-icon" aria-label={'Edit ' + office.name} onClick={() => open('Edit office', office)}><PenLine size={16}/></button>
          <button type="button" className="att-icon" aria-label={'Remove ' + office.name} onClick={() => open('Remove office', office)}><Trash2 size={16}/></button></div>}
      </li>)}</ul>
    </section>
    {draft && !readOnly && <AttendanceDialog title={draft.action} onClose={() => setDraft(null)} busy={busy}>
      <form className="attendance-form" onSubmit={submit}>
        {draft.action === 'Remove office' ? <p className="attendance-wide">Remove {item.name} as an attendance location?</p> : <>
          <label>Office name<input required value={item.name} maxLength={100} onChange={(e) => change({ name: e.target.value })}/></label>
          <label>Department<select value={item.department} onChange={(e) => change({ department: e.target.value })}><option value="">All departments</option>
            {teams.map((team) => <option key={team}>{team}</option>)}</select></label>
          <label className="attendance-wide">Office address<input required value={item.address} maxLength={300} onChange={(e) => change({ address: e.target.value })}/></label>
          <OfficeMap item={item} change={change}/>
          {[['latitude', 'Latitude', 85], ['longitude', 'Longitude', 180], ['radius', 'Radius (metres)', 50000]].map(([key, label, max]) =>
            <label key={key}>{label}<input type="number" required min={key === 'radius' ? 10 : -max} max={max} step={key === 'radius' ? 1 : 'any'}
              value={item[key]} onChange={(e) => change({ [key]: e.target.value })}/></label>)}
        </>}
        {error && <p role="alert" className="attendance-wide att-warning">{error}</p>}
        <button type="submit" className="att-primary attendance-wide" disabled={busy}>{draft.action === 'Remove office' ? draft.action : 'Save office'}</button>
      </form>
    </AttendanceDialog>}
  </div>;
}

function Rules({ plan, teams, workingDays, office, save, busy, readOnly }) {
  const [form, setForm] = useRefreshState('attendance.rules.' + office + '.' + plan.revision, {
    teams: plan.teams, enabled: plan.enabled, restricted: plan.restricted,
    weekly: plan.weekly, allowance: plan.allowance, weeklyPaid: plan.weeklyPaid, deductAbsence: plan.deductAbsence,
  });
  const [team, setTeam] = useRefreshState('attendance.weeklyTeam', '');
  const [error, setError] = useState('');
  const change = (patch) => setForm({ ...form, ...patch });
  const own = form.weekly.find((entry) => entry.department === team);
  const rule = own || form.weekly.find((entry) => !entry.department) || { days: days.map((_, i) => i).filter((i) => !workingDays.includes(i)), alternate: false };
  const others = form.weekly.filter((entry) => entry.department !== team);
  const update = (patch) => change({ weekly: [...others, { ...rule, department: team, ...patch }] });
  return <form className="att-panel att-stack" onSubmit={async (event) => {
    event.preventDefault(); setError('');
    try { await save(form); } catch (err) { setError(attendanceError(err)); }
  }}>
    <h2>{office ? 'Attendance access' : 'Weekly offs & leave policy'}</h2>
    <fieldset className="attendance-form" disabled={readOnly || busy}>
      {office ? <>
        <fieldset className="attendance-wide"><legend>Enable attendance and leave requests for</legend>
          <div className="attendance-actions">{teams.map((name) => check(name, form.teams.includes(name), () => change({ teams: toggle(form.teams, name) })))}</div>
        </fieldset>
        <div className="attendance-wide">{check('Enforce office geofences', form.enabled, () => change({ enabled: !form.enabled }))}</div>
        {form.enabled && <fieldset className="attendance-wide"><legend>Office-only departments</legend><div className="attendance-actions">
          {teams.map((name) => check(name, form.restricted.includes(name), () => change({ restricted: toggle(form.restricted, name) })))}
        </div></fieldset>}
        <p className="attendance-wide">Unchecked departments can work in the field. Office-only teams must be inside an assigned radius with precise GPS at login and logout. Everyone still needs a camera and location.</p>
      </> : <>
        <label>Weekly schedule<select value={team} onChange={(e) => setTeam(e.target.value)}><option value="">Company default</option>
          {teams.map((name) => <option key={name} value={name}>{name}{form.weekly.some((r) => r.department === name) ? ' · Custom' : ''}</option>)}</select></label>
        {team && <button type="button" className="att-quiet" disabled={!own} onClick={() => change({ weekly: others })}>{own ? 'Restore company schedule' : 'Using company schedule'}</button>}
        <fieldset className="attendance-wide"><legend>Recurring days off</legend><div className="attendance-actions">
          {days.map((name, i) => check(name, rule.days.includes(i), () => update({ days: toggle(rule.days, i), ...(i === 6 && { alternate: false }) })))}
          {check('2nd & 4th Saturday', rule.alternate, () => update({ alternate: !rule.alternate, days: rule.days.filter((d) => d !== 6) }))}
        </div></fieldset>
        <label className="attendance-wide">Annual paid leave per employee (days)<input type="number" min="0" max="366" step="1" placeholder="No limit set"
          value={form.allowance ?? ''} onChange={(e) => change({ allowance: e.target.value === '' ? null : Number(e.target.value) })}/></label>
        {check('Pay weekly offs', form.weeklyPaid, () => change({ weeklyPaid: !form.weeklyPaid }))}
        {check('Deduct absent days in payroll', form.deductAbsence, () => change({ deductAbsence: !form.deductAbsence }))}
        <p className="attendance-wide">Leave resets in January. Each completed day worked on a holiday or weekly off earns one compensatory day for that year. Schedule changes also recalculate past reports. Issued payslips stay unchanged.</p>
      </>}
      {!readOnly && <button type="submit" className="att-primary attendance-wide">{office ? 'Save attendance access' : 'Save weekly offs & leave'}</button>}
    </fieldset>
    {error && <p role="alert" className="att-warning">{error}</p>}
  </form>;
}

export function AttendancePlanning({ tab, data, today, readOnly, onSave }) {
  const [busy, setBusy] = useState(false);
  const save = async (patch, notify = false) => {
    setBusy(true);
    try {
      const result = await apiRequest('/attendance/admin/planning', { method: 'PUT', body: {
        plan: { ...data.plan, ...patch }, notify,
      } });
      const sent = result.delivery;
      onSave(sent ? 'Calendar updated. Email accepted for ' + sent.sent + ' employees. Failed deliveries · ' + sent.failed : 'Attendance settings updated.');
    } finally { setBusy(false); }
  };
  const props = { ...data, readOnly, save, busy, today };
  if (tab === 'Holidays') return <Holidays {...props}/>;
  const office = tab === 'Office & geofence';
  return <>{office && <Offices {...props}/>}<Rules key={data.plan.revision} {...props} office={office}/></>;
}
