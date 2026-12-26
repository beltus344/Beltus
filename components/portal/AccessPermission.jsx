'use client';

import { useRefreshSnapshot, useRefreshState } from './PortalRefresh';
import { useEffect, useState } from 'react';
import { Activity, ArrowLeft, BriefcaseBusiness, Building2, CalendarDays, Check, CircleDollarSign,
  ClipboardList, FileText, LayoutDashboard, LockKeyhole, Newspaper, RotateCcw, Save, Search,
  ShieldCheck, UserRoundPlus, Users, WalletCards } from 'lucide-react';
import { apiRequest } from '@/lib/api/client';
import { pageLevels } from '@/backend/src/config/page-access.mjs';
import PortalAlert, { usePortalConfirm } from './PortalAlert';
import styles from './AccessPermission.module.css';

const groups = [
  ['Sales & clients', [
    ['leads', 'Sales pipeline', BriefcaseBusiness, 'All projects, assignments and reviews'],
    ['quotes', 'Quotes', FileText, 'All quotes, prices and invoices'],
    ['clients', 'Clients', Building2, 'Full profiles and inactive accounts'],
    ['packages', 'Packages', CircleDollarSign, 'Catalogue access and package editing'],
    ['contacts', 'Contacts', Users, 'Shared contacts and lead details'],
    ['tasks', 'Tasks & follow-ups', ClipboardList, 'Team tasks, due dates and priorities'],
  ]],
  ['People & payroll', [
    ['employees', 'Employees', UserRoundPlus, 'HR profiles, documents and salary details'],
    ['attendance-management', 'Attendance Management', CalendarDays, 'Team records, locations and photos'],
    ['payroll', 'Employee Payments', WalletCards, 'Salary history and payslip issuance'],
  ]],
  ['Workspace & website', [
    ['admin-overview', 'Admin overview', LayoutDashboard, 'Pipeline, deadlines, contacts and tasks'],
    ['blog', 'Blog Management', Newspaper, 'Website posts, drafts and publishing'],
    ['analytics', 'Visitor & Cookie Analytics', Activity, 'Website activity and consent reports'],
  ]],
];
const options = groups.flatMap(([, entries]) => entries);
const initials = (name) => name.split(' ').slice(0, 2).map((part) => part[0]).join('').toUpperCase();

export default function AccessPermission({ onBack, localLists, onShared }) {
  const [confirmAction, confirmation] = usePortalConfirm();
  const [entries, setEntries] = useState([]);
  const [shared, setShared] = useState([]);
  const [name, setName] = useState('');
  const [draft, setDraft] = useState({});
  const [search, setSearch] = useRefreshState('access.search', '');
  const [version, setVersion] = useState(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState('');
  const current = entries.find((item) => item.name === name);
  const resumed = useRefreshSnapshot('access.edit', () => ({ name, draft, revision: current?.revision }));
  const matches = entries.filter((item) => item.name.toLowerCase().includes(search.trim().toLowerCase()));
  const changed = current ? options.filter(([id]) => current.pages[id] !== draft[id]) : [];
  const dirty = changed.length > 0;
  const count = Object.keys(draft).length;

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    apiRequest('/page-access', { cache: 'no-store', signal }).then((result) => {
      if (signal.aborted) return;
      setEntries(result.designations);
      setShared(result.shared);
      const entry = (!version && result.designations.find((item) => item.name === resumed?.name)) || result.designations[0];
      const unchanged = entry.name === resumed?.name && entry.revision === resumed.revision;
      setName(entry.name);
      setDraft(!version && unchanged ? resumed.draft : entry.pages);
    }).catch((problem) => { if (!signal.aborted) setError(problem.message); })
      .finally(() => { if (!signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [version, resumed]);

  useEffect(() => {
    if (!dirty) return;
    function warn(event) { event.preventDefault(); event.returnValue = ''; }
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  async function select(entry) {
    if (saving || entry?.name === name) return;
    if (dirty && !(await confirmAction({ title: 'Discard unsaved changes?', tone: 'warning',
      message: 'Your changes to ' + name + ' have not been saved.', actionLabel: 'Discard changes' }))) return;
    if (!entry) return onBack();
    setName(entry.name);
    setDraft(entry.pages);
    setSaved('');
    setError('');
  }

  function change(id, level) {
    setSaved('');
    const next = { ...draft };
    if (level) next[id] = level;
    else delete next[id];
    setDraft(next);
  }

  async function save() {
    if (!dirty || saving) return;
    const share = {};
    for (const id of ['contacts', 'tasks']) {
      if ((draft[id] || draft['admin-overview']) && !shared.includes(id)) share[id] = localLists[id];
    }
    const copied = Object.keys(share).map((id) => share[id].length + ' ' + id);
    const titlesFor = (mode) => changed.filter(([id]) => draft[id] === mode).map(([, label]) => label).join(', ');
    const views = titlesFor('view');
    const management = titlesFor('manage');
    const removed = titlesFor(undefined);
    const message = [
      'This applies to ' + current.active + ' active employee' + (current.active === 1 ? '' : 's') + ' and future employees designated ' + name + '.',
      views && 'Allow viewing ' + views + '.',
      management && 'Allow changes, including available delete or send actions, for ' + management + '.',
      removed && 'Remove additional access to ' + removed + '.',
      copied.length && 'The shared workspace will start with ' + copied.join(' and ') + ' from this browser. These lists will be stored in the CRM database.',
    ].filter(Boolean).join('\n\n');
    if (!(await confirmAction({ tone: 'warning', title: 'Apply access changes?', message, actionLabel: 'Apply changes' }))) return;
    setSaving(true);
    setError('');
    try {
      const { designation } = await apiRequest('/page-access', {
        method: 'PUT', body: { designation: name, revision: current.revision, pages: draft, share },
      });
      setEntries((rows) => rows.map((row) => row.name === name ? designation : row));
      setDraft(designation.pages);
      setShared((keys) => [...new Set([...keys, ...Object.keys(share)])]);
      if (copied.length) onShared();
      setSaved('Permissions saved for ' + name + '. Employee sidebars update automatically.');
    } catch (problem) {
      setError(problem.fields?.[0]?.message || problem.message || 'Could not save permissions.');
      requestAnimationFrame(() => document.querySelector('[data-access-error]')?.scrollIntoView({ block: 'center' }));
    } finally { setSaving(false); }
  }

  return <div className={styles.page}>
    {confirmation}
    <button className={styles.back} type="button" onClick={() => select(null)} disabled={saving}><ArrowLeft size={16} /> Back to employees</button>
    <header className={styles.heading}><span><ShieldCheck size={25} /></span><div>
      <h1>Access Permission</h1>
      <p>Choose a designation and the admin pages its employees can open.</p>
    </div></header>
    {error && <div data-access-error className={styles.error} role="alert">{error}<button type="button" onClick={() => {
      setSaved(''); setSearch(''); setError(''); setLoading(true); setVersion((v) => v + 1);
    }}>Reload permissions</button></div>}
    {loading ? <p role="status">Loading permissions…</p> : current && <div className={styles.layout}>
      <aside className={styles.sidebar}>
        <h2>Designations <span>{entries.length}</span></h2>
        <label className={styles.search}><Search size={16} /><input type="search" placeholder="Find a designation" aria-label="Find a designation" value={search} onChange={(event) => setSearch(event.target.value)} /></label>
        <div className={styles.choices}>
          {matches.map((entry) => <button key={entry.name} type="button" aria-pressed={name === entry.name}
            disabled={saving} onClick={() => select(entry)}>
            <span className={styles.initials} aria-hidden="true">{initials(entry.name)}</span>
            <span>{entry.name}<small>{entry.count} employee{entry.count === 1 ? '' : 's'} · {Object.keys(entry.pages).length} page{Object.keys(entry.pages).length === 1 ? '' : 's'}</small></span>
            {entry.name === name && <Check size={16} />}
          </button>)}
          {!matches.length && <p>No matching designations.</p>}
        </div>
      </aside>
      <section className={styles.panel}>
        <header className={styles.banner}><div><small>Selected designation</small><h2>{name}</h2>
          <p>{current.active} active · {current.count - current.active} inactive</p></div>
          <div className={styles.total}><strong>{count} / {options.length}</strong><span>Pages enabled</span></div>
        </header>
        <p className={styles.note}><LockKeyhole size={16} />View and Manage add to standard employee access. Turning a page off removes only the extra permissions.</p>
        {groups.map(([group, items]) => <section className={styles.group} key={group}>
          <h3>{group}</h3><div className={styles.grid}>
            {items.map(([id, label, Icon, description]) => {
              const level = draft[id];
              const modes = pageLevels[id];
              return <div key={id} className={styles.item} data-enabled={Boolean(level)}>
                <button type="button" role="switch" aria-checked={Boolean(level)} aria-label={label} disabled={saving}
                  onClick={() => change(id, level ? null : modes[0])}>
                  <span className={styles.icon}><Icon size={18} /></span>
                  <span>{label}</span><i />
                </button>
                <p>{description}{modes.length === 1 ? ' · View only' : ''}</p>
                {level && <div className={styles.modes} role="group" aria-label={label + ' access'}>
                  {modes.map((mode) => <button key={mode} type="button" disabled={saving || modes.length === 1}
                    aria-pressed={level === mode} onClick={() => change(id, mode)}>{mode === 'view' ? 'View' : 'Manage'}</button>)}
                </div>}
              </div>;
            })}
          </div>
        </section>)}
        <footer className={styles.footer}>
          <span role="status">{saved || (dirty ? changed.length + ' unsaved change' + (changed.length === 1 ? '' : 's') : 'No unsaved changes')}</span>
          <button type="button" disabled={!dirty || saving} onClick={() => { setDraft(current.pages); setError(''); }}><RotateCcw size={15} /> Reset</button>
          <button className={styles.save} type="button" disabled={!dirty || saving} onClick={save}><Save size={15} />{saving ? 'Saving…' : 'Save changes'}</button>
        </footer>
      </section>
    </div>}
  </div>;
}
