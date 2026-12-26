'use client';

import { useRefreshState } from './PortalRefresh';
import { useState } from 'react';
import {
  ArrowRight, ArrowUpRight, BriefcaseBusiness, CalendarDays, Check, ChevronRight,
  CircleCheck, ClipboardList, Clock3, ContactRound, Flag, IndianRupee, Laptop,
  Mail, MoonStar, Plus, RefreshCw, Sunrise, Sun, UserRoundPlus, Users,
} from 'lucide-react';
import { dayKey, openStages, projectSummary, taskSummary } from '@/lib/admin-overview.mjs';
import styles from './AdminOverview.module.css';

const rupees = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });
const shortRupees = new Intl.NumberFormat('en-IN', { notation: 'compact', maximumFractionDigits: 1 });
const dayMonth = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' });
const hourFormat = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hourCycle: 'h23', timeZone: 'Asia/Kolkata' });
const stageColors = ['#f87839', '#9675e9', '#5289ec', '#26ae95', '#e7ab39'];

function amount(value, limit) {
  const text = rupees.format(value);
  return text.length <= limit ? text : '₹' + shortRupees.format(value);
}

function Metric({ label, value, detail, icon: Icon, tone, onClick, fullValue }) {
  return (
    <button type="button" className={`${styles.metric} ${styles[tone]}`} onClick={onClick} title={fullValue}>
      {tone === 'orange' && <svg className={styles.contours} viewBox="0 0 280 150" preserveAspectRatio="none" aria-hidden="true">
        {Array.from({ length: 16 }, (_, i) => <path key={i} d={`M ${60 + i * 7} 165 C 214 ${144 - i * 3} 184 ${18 + i * 6} 295 ${18 + i * 5}`} />)}
      </svg>}
      <span className={styles.metricLabel}>
        <span className={styles.icon}><Icon size={18} /></span>
        {label}
        <ArrowUpRight className={styles.arrow} size={16} />
      </span>
      <strong aria-label={fullValue}>{value}</strong>
      <span className={styles.detail}>{detail}</span>
    </button>
  );
}

function Pipeline({ summary, onNavigate, unavailable, onRetry, readOnly }) {
  const [mode, setMode] = useRefreshState('overview.mode', 'count');
  const [highlight, setHighlight] = useState(null);
  const [retrying, setRetrying] = useState(false);
  const retry = async () => {
    setRetrying(true);
    try { await onRetry(); } finally { setRetrying(false); }
  };
  const byValue = mode === 'value';
  const total = byValue ? summary.value : summary.open.length;
  const selected = summary.stages[highlight];
  const figure = selected ? selected[mode] : total;
  const label = selected?.name || (byValue ? 'Pipeline value' : 'Open projects');
  const segments = summary.stages.map((stage, index) => {
    const previous = summary.stages.slice(0, index).reduce((sum, entry) => sum + entry[mode], 0);
    return { ...stage, start: total ? previous / total * 100 : 0, share: total ? stage[mode] / total * 100 : 0 };
  });
  return (
    <section className={styles.panel} aria-labelledby="pipeline-title">
      <div className={styles.panelHeader}>
        <h2 id="pipeline-title">Sales pipeline</h2>
        {!unavailable && <div role="group" aria-label="Measure pipeline by" className={styles.switch}>
          <button type="button" aria-pressed={!byValue} onClick={() => setMode('count')}>Projects</button>
          <button type="button" aria-pressed={byValue} onClick={() => setMode('value')}>Value</button>
        </div>}
      </div>
      {unavailable ? (
        <div className={styles.empty}>
          <p>Could not load projects.</p>
          <button type="button" onClick={retry} disabled={retrying}><RefreshCw size={15} /> {retrying ? 'Loading…' : 'Try again'}</button>
        </div>
      ) : (
        <div className={styles.chart}>
          <div className={styles.ring} aria-hidden="true">
            <svg viewBox="0 0 200 200" fill="none" strokeWidth="24">
              {!total && <circle cx="100" cy="100" r="85" stroke="#f2f0ed" />}
              {segments.map(({ name, share, start }, index) => {
                if (!share) return null;
                const gap = share === 100 ? 0 : Math.min(0.65, share / 4);
                return <circle key={name} cx="100" cy="100" r="85" pathLength="100" stroke={stageColors[index]}
                  strokeDasharray={`${share - gap} 100`} strokeDashoffset={-start - gap / 2} transform="rotate(-90 100 100)"
                  opacity={selected && highlight !== index ? 0.25 : 1} />;
              })}
            </svg>
            <div className={styles.ringText}>
              <strong title={byValue ? rupees.format(figure) : undefined}>{byValue ? amount(figure, 6) : figure}</strong>
              <span>{label}</span>
            </div>
          </div>
          <div className={styles.legend}>
            {segments.map(({ name, count, value, share }, index) => (
              <button key={name} type="button" aria-label={`${name}, ${count} project${count === 1 ? '' : 's'}, ${rupees.format(value)}`}
                onMouseEnter={() => setHighlight(index)} onMouseLeave={() => setHighlight(null)}
                onFocus={() => setHighlight(index)} onBlur={() => setHighlight(null)}
                onClick={() => onNavigate('leads', { status: name })}>
                <span className={styles.dot} style={{ background: stageColors[index] }} />
                <span>{name}</span>
                <strong title={rupees.format(value)}>{byValue ? amount(value, 10) : count}</strong>
                <span className={styles.share}>{share > 0 && share < 1 ? '<1' : Math.round(share)}%</span>
              </button>
            ))}
          </div>
        </div>
      )}
      <div className={styles.panelFooter}>
        {!readOnly && <button type="button" onClick={() => onNavigate('leads', { create: true })}><Plus size={16} /> New project</button>}
        <button type="button" onClick={() => onNavigate('leads')}>View projects <ArrowRight size={15} /></button>
      </div>
    </section>
  );
}

function FollowUps({ summary, today, onAdd, onToggle, onNavigate }) {
  const { items, completed, nextDay } = summary;
  const percent = items.length ? Math.round(completed / items.length * 100) : 0;
  return (
    <section className={styles.panel} aria-labelledby="follow-ups-title">
      <div className={styles.panelHeader}>
        <h2 id="follow-ups-title">Your follow-ups</h2>
        <span className={styles.muted}>{completed} of {items.length} done</span>
      </div>
      <div className={styles.progress} aria-hidden="true"><span style={{ width: `${percent}%` }} /></div>
      <div className={styles.tasks}>
        {items.length ? items.slice(0, 4).map((task) => {
          const due = task.due === today ? 'Today' : task.due === nextDay ? 'Tomorrow'
            : task.due ? dayMonth.format(new Date(task.due)) : task.date;
          return (
            <button className={styles.task} type="button" key={task.id} title={task.title} role="checkbox" aria-checked={task.done}
              disabled={!onToggle} onClick={() => onToggle(task.id)}>
              <span className={styles.checkbox}>{task.done && <Check size={13} strokeWidth={3} />}</span>
              <span className={styles.rowText}>
                <strong>{task.title}</strong>
                {task.related && <small>{task.related}</small>}
              </span>
              {!task.done && task.priority === 'High' && <Flag size={13} aria-label="High priority" className={styles.flag} />}
              {due && <span className={styles.due} data-urgent={!task.done && task.due === today}
                data-late={!task.done && task.due && task.due < today} title={task.due || due}>
                {!task.done && task.due && task.due < today ? 'Overdue' : due}
              </span>}
            </button>
          );
        }) : <div className={styles.empty}><CircleCheck size={25} /><p>No follow-ups yet.</p></div>}
      </div>
      <div className={styles.panelFooter}>
        {onAdd && <button type="button" onClick={onAdd}><Plus size={16} /> Add task</button>}
        <button type="button" onClick={() => onNavigate('tasks')}>All tasks <ArrowRight size={15} /></button>
      </div>
    </section>
  );
}

function Deadlines({ projects, today, onNavigate, unavailable }) {
  return (
    <section className={styles.panel} aria-labelledby="deadline-title">
      <div className={styles.panelHeader}>
        <h2 id="deadline-title">Project deadlines</h2>
        <span className={styles.muted}><Clock3 size={14} /> Nearest first</span>
      </div>
      {projects.length ? projects.slice(0, 4).map((project) => {
        const date = new Date(project.dueDate);
        const due = dayKey(date);
        const company = project.clientCompany || project.clientName;
        return <button type="button" key={project._id} className={styles.row} title={project.title} onClick={() => onNavigate('leads', { project })}>
          <span className={styles.avatar}>{company?.split(/\s+/).slice(0, 2).map((word) => word[0]).join('').toUpperCase()}</span>
          <span className={styles.rowText}><strong>{project.title}</strong><small>{company}</small></span>
          <span className={styles.stage}><span className={styles.dot} style={{ background: stageColors[openStages.indexOf(project.status)] }} />{project.status}</span>
          <span className={styles.date} data-late={due < today} title={due < today ? `Overdue since ${due}` : due}>
            <CalendarDays size={14} />{due === today ? 'Today' : dayMonth.format(date)}
          </span>
          <ChevronRight size={15} />
        </button>;
      }) : <div className={styles.empty}>
        <CalendarDays size={24} />
        <p>{unavailable ? 'Project dates unavailable.' : 'No open project deadlines.'}</p>
      </div>}
    </section>
  );
}

function RecentContacts({ contacts, onNavigate }) {
  return (
    <section className={styles.panel} aria-labelledby="contacts-title">
      <div className={styles.panelHeader}>
        <h2 id="contacts-title">Recent contacts</h2>
        <button type="button" onClick={() => onNavigate('contacts')}>All contacts <ArrowRight size={15} /></button>
      </div>
      {contacts.length ? contacts.slice(0, 4).map((person) => (
        <div key={person.id} className={styles.row}>
          <span className={styles.avatar}>{person.initials}</span>
          <span className={styles.rowText}><strong>{person.name}</strong><small>{person.company}</small></span>
          <span className={styles.badge} data-customer={person.status === 'Customer'}>{person.status}</span>
          <a href={`mailto:${person.email}`} title={person.email} aria-label={`Email ${person.name}`}><Mail size={16} /></a>
        </div>
      )) : <div className={styles.empty}><ContactRound size={24} /><p>No contacts yet.</p></div>}
    </section>
  );
}

export default function AdminOverview({ name, projects, tasks, contacts, onNavigate, onAddContact, onAddTask, onToggleTask, onRestore, onRetry, shared, readOnly }) {
  const now = new Date();
  const today = dayKey(now);
  const hour = Number(hourFormat.format(now));
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const TimeIcon = hour < 12 ? Sunrise : hour < 17 ? Sun : MoonStar;
  const firstName = name === 'Beltus Admin' ? 'Admin' : name.trim().split(/\s+/)[0] || 'Admin';
  const pipeline = projectSummary(projects || []);
  const followUps = taskSummary(tasks, today);
  const forReview = pipeline.open.filter(({ status }) => status === 'Pending Review' || status === 'Submitted').length;
  const leads = contacts.filter(({ status }) => status === 'Lead').length;
  const urgent = followUps.overdue || followUps.dueToday;
  const reminders = [
    urgent && `${urgent} follow-up${urgent === 1 ? '' : 's'} ${followUps.overdue ? 'overdue' : 'due today'}`,
    forReview && `${forReview} project${forReview === 1 ? '' : 's'} awaiting review`,
  ].filter(Boolean);
  return (
    <div className={styles.workspace}>
      <div className={styles.heading}>
        <div>
          <h1>{greeting}, {firstName} <TimeIcon size={27} strokeWidth={1.8} aria-hidden="true" /></h1>
          <p>{reminders.length ? `You have ${reminders.join(' and ')}.` : 'Here’s your business overview for today.'}</p>
        </div>
        <div className={styles.actions}>
          {onAddContact && <button type="button" onClick={onAddContact}><UserRoundPlus size={17} /> Add contact</button>}
          {!readOnly && <button type="button" onClick={() => onNavigate('quotes', { create: true })}><Plus size={18} /> New quote</button>}
        </div>
      </div>
      <div className={styles.metrics}>
        <Metric label="Pipeline value" icon={IndianRupee} tone="orange" value={projects ? amount(pipeline.value, 10) : '—'}
          fullValue={projects ? rupees.format(pipeline.value) : undefined}
          detail={projects ? 'Estimated open work' : 'Data unavailable'} onClick={() => onNavigate('leads', { status: 'Open' })} />
        <Metric label="Open projects" icon={BriefcaseBusiness} tone="purple" value={projects ? pipeline.open.length : '—'}
          detail={projects ? `${pipeline.completed} completed` : 'Data unavailable'} onClick={() => onNavigate('leads', { status: 'Open' })} />
        <Metric label="Total contacts" icon={Users} tone="teal" value={contacts.length}
          detail={`${leads} lead${leads === 1 ? '' : 's'}`} onClick={() => onNavigate('contacts')} />
        <Metric label="Open tasks" icon={ClipboardList} tone="blue" value={followUps.remaining}
          detail={`${followUps.dueToday} due today`} onClick={() => onNavigate('tasks')} />
      </div>
      <div className={styles.panels}>
        <Pipeline readOnly={readOnly} summary={pipeline} unavailable={!projects} onNavigate={onNavigate} onRetry={onRetry} />
        <FollowUps summary={followUps} today={today} onAdd={onAddTask} onToggle={onToggleTask} onNavigate={onNavigate} />
        <Deadlines projects={pipeline.open} today={today} unavailable={!projects} onNavigate={onNavigate} />
        <RecentContacts contacts={contacts} onNavigate={onNavigate} />
      </div>
      {!readOnly && !shared && <div className={styles.storage}>
        <Laptop size={15} />
        <span>Contacts and follow-ups are saved in this browser.</span>
        <button type="button" onClick={onRestore}>Restore sample data</button>
      </div>}
    </div>
  );
}
