'use client';

import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import {
  ArrowUpRight, Building2, ChevronDown, CircleCheck, LayoutGrid, List, Mail, MoreHorizontal,
  Pencil, Phone, Plus, RefreshCw, Search, ShieldCheck, Users, X,
} from 'lucide-react';
import { DirectoryAvatar } from './DirectoryPhoto';
import styles from './AccountDirectory.module.css';

function AccountActions({ account, options, kind }) {
  const [open, setOpen] = useState(false);
  const trigger = useRef(null);
  const menu = useRef(null);

  useLayoutEffect(() => {
    if (!open) return;
    const anchor = trigger.current;
    const panel = menu.current;
    function position() {
      const rect = anchor.getBoundingClientRect();
      if (rect.bottom < 0 || rect.top > window.innerHeight) {
        setOpen(false);
        return;
      }
      const top = rect.bottom + 6;
      const y = top + panel.offsetHeight <= window.innerHeight - 10 ? top : rect.top - panel.offsetHeight - 6;
      panel.style.top = Math.max(10, y) + 'px';
      panel.style.left = Math.max(10, Math.min(rect.right, window.innerWidth - 10) - panel.offsetWidth) + 'px';
    }
    function closeOutside(event) {
      if (!panel.contains(event.target) && !anchor.contains(event.target)) setOpen(false);
    }
    position();
    panel.querySelector('button').focus({ preventScroll: true });
    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('focusin', closeOutside);
    document.addEventListener('scroll', position, true);
    window.addEventListener('resize', position);
    return () => {
      document.removeEventListener('pointerdown', closeOutside);
      document.removeEventListener('focusin', closeOutside);
      document.removeEventListener('scroll', position, true);
      window.removeEventListener('resize', position);
    };
  }, [open]);

  function handleKeys(event) {
    if (event.key === 'Escape') {
      setOpen(false);
      trigger.current.focus({ preventScroll: true });
    }
    if (['ArrowDown', 'ArrowUp'].includes(event.key)) {
      event.preventDefault();
      const items = [...menu.current.querySelectorAll('button:enabled')];
      const direction = event.key === 'ArrowDown' ? 1 : -1;
      items[(items.indexOf(document.activeElement) + direction + items.length) % items.length].focus();
    }
  }

  return <>
    <button className={styles.more} type="button" ref={trigger} aria-label={'Actions for ' + account.name}
      title={kind + ' actions'} aria-haspopup="menu" aria-expanded={open} onKeyDown={(event) => {
        if (event.key === 'ArrowDown') { event.preventDefault(); setOpen(true); }
      }} onClick={() => setOpen(!open)}><MoreHorizontal size={20} /></button>
    {open && createPortal(<div className={styles.menu} ref={menu} role="menu" aria-label={'Actions for ' + account.name} onKeyDown={handleKeys}>
      {options.filter(Boolean).map(([label, Icon, action, style, disabled]) =>
        <button key={label} type="button" role="menuitem" className={styles[style]} disabled={disabled}
          onClick={() => { setOpen(false); action(account); }}><Icon size={16} />{label}</button>)}
    </div>, document.body)}
  </>;
}

function Status({ value }) {
  return <span className={styles.status} data-active={value === 'Active'}><i />{value}</span>;
}

function Contact({ account }) {
  const { email, phone, invitationStatus } = account;
  return <div className={styles.contact}>
    <a href={'mailto:' + email} title={email}><Mail size={15} /><span>{email}</span></a>
    {phone && <a href={'tel:' + phone.replace(/[^\d+]/g, '')} title={phone}><Phone size={15} /><span>{phone}</span></a>}
    {invitationStatus && <small data-state={invitationStatus}>
      {invitationStatus === 'Sent' && <CircleCheck size={13} />}Sign-in email: {invitationStatus}
    </small>}
  </div>;
}

function ProfileLink({ account, onView, className, children, config }) {
  return <Link href={config.profilePath(account)} prefetch={false} className={className}
    aria-label={'View profile of ' + account.name} onNavigate={(event) => {
      event.preventDefault();
      onView(account);
    }}>{children}</Link>;
}

function Identity({ account, config, card = false }) {
  const subtitle = config.subtitle(account);
  return <>
    <DirectoryAvatar account={account} size={card ? 112 : 44} />
    <span><strong title={account.name}>{account.name}</strong><small title={subtitle}>{subtitle}</small></span>
  </>;
}

function AccountCard({ account, actions, tone, config }) {
  const detail = config.detail(account);
  const actionLabel = actions.edit ? 'Edit details' : 'Create quote';
  const onAction = account.protectedAccount ? null : actions.edit ?? actions.quote;
  return <article className={styles.card} data-tone={tone} aria-label={account.name}>
    <div className={styles.cover}>
      <svg viewBox="0 0 360 100" preserveAspectRatio="none" aria-hidden="true">
        {Array.from({ length: 14 }, (_, i) => <path key={i}
          d={'M-20 ' + (21 + i * 6) + ' C120 ' + (174 - i * 5) + ' 195 ' + (-80 + i * 9) + ' 380 ' + (18 + i * 7)} />)}
      </svg>
      <Status value={account.status} />
      <AccountActions account={account} kind={config.kind} options={config.menu(account, actions)} />
    </div>
    <div className={styles.identity}><Identity config={config} account={account} card /></div>
    <span className={styles.identifier}>{account[config.idKey]}</span>
    <div className={styles.info}>
      <span><Building2 size={15} /><span title={detail}>{detail}</span></span>
      <Contact account={account} />
    </div>
    <footer>
      <ProfileLink config={config} account={account} onView={actions.view} className={styles.profileLink}>
        View profile <ArrowUpRight size={15} />
      </ProfileLink>
      {onAction && <button type="button" aria-label={actionLabel} title={actionLabel} onClick={() => onAction(account)}>
        {actions.edit ? <Pencil size={15} /> : <Plus size={15} />}<span>{actionLabel}</span>
      </button>}
    </footer>
  </article>;
}

function AccountList({ rows, actions, config }) {
  return <div className={styles.list}>
    <table aria-label={config.kind + ' table'}>
      <thead><tr>{[config.kind, config.kind + ' ID', config.column, 'Contact', 'Status', 'Actions'].map((name) =>
        <th scope="col" key={name}>{name}</th>)}</tr></thead>
      <tbody>{rows.map((account, index) =>
        <tr key={account.id} data-tone={index % 6}>
          <td><ProfileLink config={config} className={styles.identity} account={account} onView={actions.view}>
            <Identity config={config} account={account} />
          </ProfileLink></td>
          <td><span className={styles.identifier}>{account[config.idKey]}</span></td>
          <td>{config.detail(account)}</td>
          <td><Contact account={account} /></td>
          <td><Status value={account.status} /></td>
          <td><AccountActions account={account} kind={config.kind} options={config.menu(account, actions)} /></td>
        </tr>
      )}</tbody>
    </table>
  </div>;
}

export default function AccountDirectory({ config, accounts, loading, error, filters, setFilters, onRefresh, onPermissions, onAdd, actions }) {
  const { kind, title, viewKey, groupKey } = config;
  const plural = title.toLowerCase();
  const [view, setView] = useState(() => {
    try { return localStorage.getItem(viewKey) === 'list' ? 'list' : 'grid'; }
    catch { return 'grid'; }
  });
  function changeView(value) {
    setView(value);
    try { localStorage.setItem(viewKey, value); } catch { /* Private browsing can disable storage. */ }
  }
  const { query = '', [groupKey]: group = '', status = '' } = filters;
  const filtered = Boolean(query || group || status);
  const groups = useMemo(() => [...new Set(accounts.map((account) => account[groupKey]).filter(Boolean))].sort(), [accounts, groupKey]);
  const matches = useMemo(() => accounts.filter((account) => config.matches(account, { query, [groupKey]: group }))
    .sort(config.compare), [accounts, config, query, groupKey, group]);
  const rows = status ? matches.filter((account) => account.status === status) : matches;
  const active = matches.filter((account) => account.status === 'Active').length;
  const counts = [['', 'All ' + plural, matches.length], ['Active', 'Active', active], ['Inactive', 'Inactive', matches.length - active]];
  const update = (key, value) => setFilters((current) => ({ ...current, [key]: value }));

  return <div className={styles.directory}>
    <header className={styles.heading}>
      <div>
        <h1>{title}</h1>
        <p>{loading && !accounts.length ? 'Loading ' + plural + '…' : config.summary(accounts.length, groups.length)}</p>
      </div>
      <div className={styles.actions}>
        {onPermissions ? <button type="button" className={styles.permissions} onClick={onPermissions}>
          <ShieldCheck size={17} />Access Permission
        </button> : <button type="button" onClick={onRefresh} disabled={loading} aria-label="Refresh" title={'Refresh ' + plural}>
          <RefreshCw size={15} className={loading ? 'animate-spin' : ''} /><span>Refresh</span>
        </button>}
        {onAdd && <button className={styles.primary} type="button" onClick={onAdd}><Plus size={17} />Add {kind.toLowerCase()}</button>}
      </div>
    </header>
    <div className={styles.toolbar}>
      <div className={styles.search}><Search size={18} />
        <input type="search" value={query} onChange={(event) => update('query', event.target.value)}
          aria-label={'Search ' + plural} placeholder={config.placeholder} />
      </div>
      <label className={styles.department}><Building2 size={16} />
        <select aria-label={config.groupLabel} value={group} onChange={(event) => update(groupKey, event.target.value)}>
          <option value="">All {config.groupPlural}</option>
          {group && !groups.includes(group) && <option>{group}</option>}
          {groups.map((name) => <option key={name}>{name}</option>)}
        </select><ChevronDown size={15} />
      </label>
      <div className={styles.switcher} role="group" aria-label={kind + ' view'}>
        {[[LayoutGrid, 'grid', 'Card view'], [List, 'list', 'List view']].map(([Icon, mode, label]) =>
          <button key={mode} aria-label={label} title={label} type="button"
            aria-pressed={view === mode} onClick={() => changeView(mode)}><Icon size={17} /></button>)}
      </div>
    </div>
    <div className={styles.filters} role="group" aria-label={kind + ' status'}>
      {counts.filter(([key]) => !key || actions.status).map(([key, label, count]) => <button type="button" key={key} aria-pressed={status === key}
        onClick={() => update('status', key)}>{label}<span>{count}</span></button>)}
      {filtered && <button type="button" className={styles.reset} onClick={() => setFilters({})}>Clear filters <X size={14} /></button>}
    </div>
    <section aria-label={config.region} aria-busy={loading}>
      {rows.length ? view === 'list' ? <AccountList config={config} rows={rows} actions={actions} />
        : <div className={styles.cards}>{rows.map((account, index) =>
            <AccountCard config={config} key={account.id} account={account} actions={actions} tone={index % 6} />)}</div>
        : <div className={styles.empty} role="status">
            <Users size={28} />
            <strong>{loading ? 'Loading ' + plural + '…' : error ? 'Unable to load ' + plural :
              filtered ? 'No matching ' + plural : 'No ' + plural + ' yet'}</strong>
            {!loading && <p>{error ? 'Select Refresh to try again.' : filtered ? 'Try another search or clear your filters.' : onAdd ? 'Select Add ' + kind.toLowerCase() + ' to create your first profile.' : 'No profiles to display.'}</p>}
          </div>}
    </section>
  </div>;
}
