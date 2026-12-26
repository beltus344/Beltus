'use client';

import { useRefreshState } from './PortalRefresh';
import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, BadgeCheck, Check, Copy, IdCard, LoaderCircle, Mail, Pencil, Phone, RefreshCw, UserRound } from 'lucide-react';
import { DirectoryAvatar } from './DirectoryPhoto';
import styles from './AccountProfile.module.css';

const missing = 'Not provided';

function Identity({ account, kind, identifier, subtitle, showPhone }) {
  const [copyState, setCopyState] = useState('');
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);

  async function copyId() {
    try {
      await navigator.clipboard.writeText(identifier);
      setCopyState('Copied');
    } catch {
      setCopyState('Select the ID to copy it manually.');
    }
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopyState(''), 2500);
  }

  return <aside className={styles.identity} aria-label={kind + ' identification'}>
    <div className={styles.portrait}>
      <DirectoryAvatar account={account} size={360} />
      <span className={styles.status} data-active={account.status === 'Active'}><i />{account.status}</span>
    </div>
    <div className={styles.summary}>
      <h1>{account.name}</h1>
      <p>{subtitle}</p>
      <div className={styles.identifier}>
        <IdCard size={16} /><span className="sr-only">{kind} ID</span>
        <strong>{identifier}</strong>
        <button type="button" aria-label={'Copy ' + kind.toLowerCase() + ' ID'} title={'Copy ' + kind.toLowerCase() + ' ID'} onClick={copyId}>
          {copyState === 'Copied' ? <Check size={15} /> : <Copy size={15} />}
        </button>
      </div>
      <span className={styles.copied} role="status">{copyState}</span>
    </div>
    <dl className={styles.contacts}>
      <div><Mail size={17} /><dt>{kind === 'Client' ? 'Registered email' : 'Work email'}</dt><dd><a href={'mailto:' + account.email}>{account.email}</a></dd></div>
      {showPhone && <div><Phone size={17} /><dt>Phone</dt><dd>{account.phone
        ? <a href={'tel:' + account.phone.replace(/[^\d+]/g, '')}>{account.phone}</a> : missing}</dd></div>}
      {account.invitationStatus && <div><BadgeCheck size={17} /><dt>Sign-in email</dt><dd>{account.invitationStatus}</dd></div>}
    </dl>
  </aside>;
}

export function Panel({ title, icon: Icon, tone, fields, children }) {
  return <section className={styles.panel} data-tone={tone}>
    <h2><span><Icon size={18} /></span>{title}</h2>
    {fields && <dl className={styles.fields} data-count={fields.length}>
      {fields.map(([label, value]) => <div key={label}>
        <dt>{label}</dt>
        <dd>{value === '' || value == null ? missing : value}</dd>
      </div>)}
    </dl>}
    {children}
  </section>;
}

export default function AccountProfile({
  account, kind, identifier, subtitle, showPhone = true, sections, action, onEdit, onBack, loading, error, onRefresh, children,
}) {
  const plural = kind.toLowerCase() + 's';
  const [section, setSection] = useRefreshState('profile.section', 'overview');
  const back = useRef(null);
  useEffect(() => { back.current?.focus({ preventScroll: true }); }, []);

  return <div className={styles.profile}>
    <header className={styles.toolbar}>
      <button ref={back} type="button" onClick={onBack}><ArrowLeft size={17} />Back to {plural}</button>
      {account && <div>
        {action}
        {onEdit && <button type="button" className={styles.primary} onClick={() => onEdit(account)}><Pencil size={15} />Edit details</button>}
      </div>}
    </header>
    {account ? <div className={styles.layout}>
      <Identity account={account} kind={kind} identifier={identifier} subtitle={subtitle} showPhone={showPhone} />
      <div className={styles.details}>
        <div className={styles.tabs} role="group" aria-label="Profile sections">
          {sections.map(([key, label, Icon]) => <button type="button" aria-pressed={section === key}
            key={key} onClick={() => setSection(key)}><Icon size={16} />{label}</button>)}
        </div>
        {children(section)}
      </div>
    </div> : <section className={styles.empty} role="status">
      {loading ? <><LoaderCircle className="animate-spin" size={24} />Loading {kind.toLowerCase()} profile…</> :
        <><UserRound size={26} /><h1>{kind}{error ? ' profile unavailable' : ' not found'}</h1>
          <p>{error || 'This account may have been deleted. Check the ' + kind.toLowerCase() + ' directory for the current list.'}</p>
          <button type="button" onClick={onRefresh}><RefreshCw size={15} />Refresh</button></>}
    </section>}
  </div>;
}
