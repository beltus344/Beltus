'use client';

import { useEffect, useRef, useState } from 'react';
import {
  ArrowUpRight, CalendarDays, ChevronDown, ChevronRight, CornerDownLeft, Eye, Headset,
  LogOut, Menu, PanelLeftClose, PanelLeftOpen, Search, Settings, ShieldCheck, X,
} from 'lucide-react';
import Logo from '@/components/ui/Logo';
import styles from './WorkspaceShell.module.css';

const roleNames = { admin: 'Admin', employee: 'Employee', client: 'Client' };
const compactKey = 'beltus.navigation.compact';
const dateFormat = new Intl.DateTimeFormat('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });

function Today() {
  const [date, setDate] = useState(() => dateFormat.format(new Date()));
  useEffect(() => {
    const update = () => setDate(dateFormat.format(new Date()));
    const timer = setInterval(update, 60000);
    window.addEventListener('focus', update);
    return () => { clearInterval(timer); window.removeEventListener('focus', update); };
  }, []);
  return <span className={styles.date}><CalendarDays size={16} />{date}</span>;
}

function AccountMenu({ avatar, name, email, subtitle, onSettings, onLogout }) {
  const [open, setOpen] = useState(false);
  const wrapper = useRef(null);
  const trigger = useRef(null);
  useEffect(() => {
    if (!open) return;
    function outside(event) {
      if (!wrapper.current?.contains(event.target)) setOpen(false);
    }
    function escape(event) {
      if (event.key === 'Escape') {
        setOpen(false);
        trigger.current?.focus();
      }
    }
    document.addEventListener('pointerdown', outside);
    document.addEventListener('focusin', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('focusin', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);

  return <div className={styles.account} ref={wrapper}>
    <button type="button" className={styles.profile} aria-label="Account menu" ref={trigger}
      aria-expanded={open} aria-controls={open ? 'workspace-account' : undefined} onClick={() => setOpen(!open)}>
      {avatar}
      <span className={styles.identity}><strong>{name}</strong><small>{subtitle}</small></span>
      <ChevronDown size={15} />
    </button>
    {open && <div className={styles.popover} id="workspace-account">
      <div><strong>{name}</strong><span>{email}</span></div>
      <button type="button" onClick={() => { setOpen(false); trigger.current?.focus(); onSettings(); }}>
        <Settings size={16} />Profile settings
      </button>
      <button type="button" onClick={onLogout}><LogOut size={16} />Sign out</button>
    </div>}
  </div>;
}

function AccessIcon({ level }) {
  if (!level) return null;
  const Icon = level === 'view' ? Eye : ShieldCheck;
  const description = level === 'view' ? 'View access' : 'Manage access';
  return <span className={styles.access} title={description} aria-hidden="true"><Icon size={15} /></span>;
}

function PageFinder({ pages, navigate, onClose }) {
  const dialog = useRef(null);
  const input = useRef(null);
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState(0);
  const words = query.toLowerCase().trim().split(/\s+/);
  const matches = pages.filter(({ label, group, keywords }) => {
    const target = [label, group, keywords].join(' ').toLowerCase();
    return words.every((word) => target.includes(word));
  });
  const active = Math.min(index, matches.length - 1);
  useEffect(() => {
    const element = dialog.current;
    const opener = document.activeElement;
    element.showModal();
    input.current?.focus();
    return () => {
      element.close();
      opener?.focus({ preventScroll: true });
    };
  }, []);
  const selected = matches[active]?.id;
  useEffect(() => {
    if (selected) document.getElementById('find-' + selected)?.scrollIntoView({ block: 'nearest' });
  }, [selected]);

  function handleKey(event) {
    if (event.nativeEvent.isComposing || !matches.length) return;
    if (event.key === 'Enter') {
      event.preventDefault();
      navigate(selected);
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      setIndex((active + (event.key === 'ArrowDown' ? 1 : -1) + matches.length) % matches.length);
    }
  }
  return <dialog className={styles.finder} ref={dialog} aria-label="Find a page" onCancel={onClose}
    onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <div>
      <div className={styles.query}>
        <Search size={20} />
        <input ref={input} role="combobox" aria-label="Search pages" aria-expanded="true" aria-autocomplete="list"
          aria-controls="workspace-matches" aria-activedescendant={selected ? 'find-' + selected : undefined}
          value={query} onChange={(event) => { setQuery(event.target.value); setIndex(0); }}
          onKeyDown={handleKey} placeholder="Search pages…" autoComplete="off" />
        <button type="button" className={styles.iconButton} onClick={onClose} aria-label="Close page search"><X size={18} /></button>
      </div>
      <div className={styles.results} role="listbox" id="workspace-matches" aria-label="Workspace pages">
        {matches.map(({ id, icon: Icon, label, group, level }, i) =>
          <button key={id} type="button" role="option" id={'find-' + id} aria-selected={active === i} tabIndex={-1}
            onClick={() => navigate(id)}>
            <Icon size={18} /><span>{label}<small>{group}</small></span><AccessIcon level={level} />
            {active === i && <CornerDownLeft size={16} />}
          </button>)}
      </div>
      {!matches.length && <p role="status">No matching pages. Try another name.</p>}
    </div>
  </dialog>;
}

function NavigationItem({ item, current, navigate, expanded, onToggle, onSelect }) {
  const { id, label, icon: Icon, count, level } = item;
  const hint = level ? label + (level === 'view' ? ' · View access' : ' · Manage access') : label;
  const submenu = item.submenu;
  const show = submenu && current === id && expanded;
  const link = <button type="button" title={hint} className={styles.link}
    aria-current={current === id && !show ? 'page' : undefined} aria-label={label}
    aria-expanded={submenu ? Boolean(show) : undefined} aria-controls={show ? 'sections-' + id : undefined}
    aria-describedby={level || count != null ? 'access-' + id : undefined}
    onClick={() => submenu ? onToggle(id) : navigate(id)}>
    <Icon size={18} strokeWidth={1.85} aria-hidden="true" />
    <span className={styles.label}>{label}</span>
    <AccessIcon level={level} />
    {count > 0 && <span className={styles.count}>{count}</span>}
    {(level || count != null) && <span hidden id={'access-' + id}>
      {level && (level === 'view' ? 'View access. ' : 'Manage access. ')}{count != null && count + ' open tasks'}
    </span>}
  </button>;
  if (!submenu) return link;
  return <div className={styles.branch}>
    {link}
    {show && <div id={'sections-' + id} className={styles.submenu} role="group" aria-label={label + ' sections'}>
      {submenu.items.map(({ id: key, label: title, icon: ChildIcon, count: pending }) =>
        <button key={key} type="button" className={styles.link} aria-label={title}
          aria-current={submenu.active.id === key ? 'page' : undefined}
          aria-describedby={pending > 0 ? 'pending-' + id + '-' + key : undefined}
          onClick={() => onSelect(key)}>
          <ChildIcon size={16} aria-hidden="true" />
          <span className={styles.label}>{title}</span>
          {pending > 0 && <span id={'pending-' + id + '-' + key} className={styles.count} aria-live="polite">{pending}</span>}
        </button>)}
    </div>}
  </div>;
}

function useDrawer() {
  const [open, setOpen] = useState(false);
  const panel = useRef(null);
  const trigger = useRef(null);
  useEffect(() => {
    if (!open) return;
    const drawer = panel.current;
    const opener = trigger.current;
    const narrow = window.matchMedia('(max-width: 850px)');
    const closeOnDesktop = () => { if (!narrow.matches) setOpen(false); };
    closeOnDesktop();
    drawer.querySelector('[data-dismiss]')?.focus({ preventScroll: true });
    const handleKey = (event) => {
      if (event.key === 'Escape') setOpen(false);
      if (event.key !== 'Tab') return;
      const controls = [...drawer.querySelectorAll('a[href], button:enabled')].filter((element) => element.getClientRects().length);
      const first = controls[0];
      const last = controls.at(-1);
      const active = document.activeElement;
      if (!drawer.contains(active) || active === (event.shiftKey ? first : last)) {
        event.preventDefault();
        (event.shiftKey ? last : first)?.focus();
      }
    };
    narrow.addEventListener('change', closeOnDesktop);
    document.addEventListener('keydown', handleKey);
    return () => {
      narrow.removeEventListener('change', closeOnDesktop);
      document.removeEventListener('keydown', handleKey);
      if (narrow.matches) opener?.focus({ preventScroll: true });
    };
  }, [open]);
  return { open, setOpen, panel, trigger };
}

// The same filtered page list drives both navigation surfaces.
export default function WorkspaceShell({ role, pages, current, detail, name, email, subtitle, avatar,
  onNavigate, onLogout, children }) {
  const { open, setOpen, panel, trigger } = useDrawer();
  const [compact, setCompact] = useState(false);
  const [finding, setFinding] = useState(false);
  const [shortcutKey, setShortcutKey] = useState('Ctrl K');
  const currentPage = pages.find((item) => item.id === current);
  const [folded, setFolded] = useState(false);
  const submenu = currentPage?.submenu;
  const expanded = Boolean(submenu) && !folded;
  const isCompact = compact && !expanded;
  const settings = pages.find((item) => item.id === 'settings');
  const groups = [...new Set(pages.filter((item) => item !== settings).map((item) => item.group))];
  const roleName = roleNames[role];

  useEffect(() => {
    if (/Mac|iPhone|iPad/.test(navigator.platform)) setShortcutKey('⌘ K');
    try { setCompact(localStorage.getItem(compactKey) === 'true'); } catch { /* Storage is optional. */ }
  }, []);
  useEffect(() => {
    const shortcut = (event) => {
      if (event.defaultPrevented || event.repeat || !(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'k') return;
      if (open || document.querySelector('[role="dialog"], [role="alertdialog"], dialog[open]') ||
        event.target.closest?.('input, textarea, select, [contenteditable="true"]')) return;
      event.preventDefault();
      setFinding(true);
    };
    window.addEventListener('keydown', shortcut);
    return () => window.removeEventListener('keydown', shortcut);
  }, [open]);
  useEffect(() => {
    const active = panel.current?.querySelector('[aria-current="page"]');
    if (!active) return;
    const branch = expanded && active.closest('.' + styles.branch);
    if (branch) branch.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    active.scrollIntoView({ block: 'nearest', behavior: 'instant' });
  }, [current, open, isCompact, expanded, submenu?.active.id, panel]);

  function toggleSize() {
    setCompact(!isCompact);
    if (submenu) setFolded(!isCompact);
    try { localStorage.setItem(compactKey, String(!isCompact)); } catch { /* Keep the setting for this tab. */ }
  }
  function toggleBranch(id) {
    if (current === id) {
      setFolded(!folded);
      return;
    }
    // On phones, leave the drawer open until a section is chosen.
    setFolded(false);
    onNavigate(id);
  }
  function chooseSection(id) {
    submenu.select(id);
    setOpen(false);
  }
  function navigate(id) {
    if (!pages.some((item) => item.id === id)) return;
    setFinding(false);
    setFolded(false);
    setOpen(false);
    onNavigate(id);
  }

  return <>
    <aside id="crm-navigation" ref={panel} role={open ? 'dialog' : undefined}
      aria-modal={open || undefined} aria-label="Workspace navigation"
      className={styles.sidebar} data-open={open} data-compact={isCompact}>
      <div className={styles.brand}>
        <Logo href="/" showText={false} size={40} className={styles.logo} />
        <div><strong>Beltus</strong><span>{roleName} workspace</span></div>
        <button type="button" data-dismiss aria-label="Close sidebar" onClick={() => setOpen(false)}
          className={styles.close}><X size={20} /></button>
      </div>
      <nav aria-label={role === 'client' ? 'Client portal sections' : 'CRM sections'} className={styles.navigation}>
        <div className={styles.scroll}>
          {groups.map((group) => <div key={group} className={styles.group}>
            <h2>{group}</h2>
            {pages.filter((item) => item.group === group && item !== settings).map((item) =>
              <NavigationItem key={item.id} item={item} current={current} navigate={navigate}
                expanded={expanded} onToggle={toggleBranch} onSelect={chooseSection} />)}
          </div>)}
          {role === 'client' && <div className={styles.support}>
            <Headset size={22} />
            <strong>Need help?</strong>
            <p>Talk to the Beltus team about your account or project.</p>
            <a href="/contact" target="_blank" rel="noopener noreferrer" title="Contact support" aria-label="Contact support">
              <Headset size={18} /><span>Contact support</span><ArrowUpRight size={15} />
            </a>
          </div>}
        </div>
        <div className={styles.bottom}>
          {settings && <NavigationItem item={settings} current={current} navigate={navigate} />}
          <button type="button" title="Log out" aria-label="Log out" className={styles.link} onClick={onLogout}>
            <LogOut size={18} /><span className={styles.label}>Log out</span>
          </button>
        </div>
      </nav>
    </aside>
    {open && <button className={styles.scrim} tabIndex={-1} aria-label="Close navigation" type="button" onClick={() => setOpen(false)} />}
    <main className="crm-main" inert={open}>
      <header className={styles.header}>
        <button type="button" className={styles.menu} ref={trigger} onClick={() => setOpen(true)}
          aria-label="Open navigation" aria-controls="crm-navigation" aria-expanded={open}><Menu size={21} /></button>
        <button type="button" className={styles.resize} onClick={toggleSize} aria-controls="crm-navigation"
          aria-label={isCompact ? 'Expand sidebar' : 'Collapse sidebar'} title={isCompact ? 'Expand sidebar' : 'Collapse sidebar'}>
          {isCompact ? <PanelLeftOpen size={19} /> : <PanelLeftClose size={19} />}
        </button>
        <div className={styles.breadcrumb}>
          <small>{submenu ? currentPage.label : roleName + ' workspace'}</small>
          {detail ? <button type="button" onClick={() => navigate(current)}>{currentPage?.label}</button>
            : <span>{submenu ? currentPage.label : currentPage?.group}</span>}
          <ChevronRight size={14} />
          <strong>{detail || submenu?.active.label || currentPage?.label}</strong>
        </div>
        <button type="button" className={styles.search} aria-label="Find a page" aria-haspopup="dialog" onClick={() => setFinding(true)}>
          <Search size={17} /><span>Find a page</span><kbd>{shortcutKey}</kbd>
        </button>
        <Today />
        <AccountMenu name={name} email={email} avatar={avatar} subtitle={subtitle || roleName}
          onSettings={() => navigate('settings')} onLogout={onLogout} />
      </header>
      {children}
    </main>
    {finding && <PageFinder pages={pages} navigate={navigate} onClose={() => setFinding(false)} />}
  </>;
}
