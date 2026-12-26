'use client';

import { RefreshForm, useRefreshRecord, useRefreshState } from './PortalRefresh';
import PortalAlert, { usePortalConfirm } from './PortalAlert';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Activity, ArrowUpRight, BriefcaseBusiness, CalendarDays, Check, Clock3, ExternalLink, Eye, Plus, RefreshCw, RotateCcw, Search, Send, Trash2, UserRound, X } from 'lucide-react';
import { apiRequest } from '@/lib/api/client';
import { openStages } from '@/lib/admin-overview.mjs';

const STATUS_OPTIONS = [...openStages, 'Completed', 'Declined'];
const matchesStage = (project, filter) => filter === 'All' ||
  (filter === 'Open' ? openStages.includes(project.status) : project.status === filter);
const money = (value) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(Number(value) || 0);
const dateTime = (value) => value ? new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' }).format(new Date(value)) : '—';
const dateOnly = (value) => value ? new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeZone: 'Asia/Kolkata' }).format(new Date(value)) : '—';
const indiaDateKey = (value) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(value);
const todayInput = () => { const [year, month, day] = indiaDateKey(new Date()).split('-').map(Number); const date = new Date(Date.UTC(year, month - 1, day + 7)); return date.toISOString().slice(0, 10); };
const isSales = (session) => /sales/i.test(session?.employeeProfile?.designation || '');
const employeeMatchesService = (employee, serviceType) => {
  const team = `${employee.designation || ''} ${employee.department || ''}`.toLowerCase();
  const webTeam = /web|developer|development|engineering|frontend|backend|software/.test(team);
  const marketingTeam = /digital marketing|marketing|seo|sem|social media|content/.test(team);
  if (serviceType === 'Web Development') return webTeam;
  if (serviceType === 'Digital Marketing') return marketingTeam;
  if (serviceType === 'Other') return webTeam || marketingTeam;
  return false;
};

export default function ProjectManagement({ session, projects = [], initialView, onProjectsChange = () => {} }) {
  const isAdmin = (session?.role === 'admin' && !session.quoteClientAdmin) || session?.pageAccess?.leads === 'manage';
  const allProjects = isAdmin || session?.pageAccess?.leads === 'view';
  const [confirmAction, confirmation] = usePortalConfirm();
  const [deletingId, setDeletingId] = useState('');
  const listVersion = useRef(0);
  const canSubmit = isAdmin || isSales(session);
  const [employees, setEmployees] = useState([]);
  const [registeredClients, setRegisteredClients] = useState([]);
  const [selectedClientId, setSelectedClientId] = useRefreshState('project.selectedClientId', '');
  const [otherClientName, setOtherClientName] = useRefreshState('project.otherClientName', '');
  const [clientCompany, setClientCompany] = useRefreshState('project.clientCompany', '');
  const [clientEmail, setClientEmail] = useRefreshState('project.clientEmail', '');
  const [search, setSearch] = useRefreshState('project.search', '');
  const [statusFilter, setStatusFilter] = useRefreshState('project.statusFilter', initialView?.status || 'All');
  const [showCreate, setShowCreate] = useRefreshState('project.showCreate', canSubmit && Boolean(initialView?.create));
  const [selected, setSelected] = useRefreshRecord('project.selected', projects, initialView?.project);
  const [notice, setNotice] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [busyId, setBusyId] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [revisionProject, setRevisionProject] = useRefreshRecord('project.revisionProject', projects);
  const [submitProject, setSubmitProject] = useRefreshRecord('project.submitProject', projects);
  const [progressProject, setProgressProject] = useRefreshRecord('project.progressProject', projects);
  const [createServiceType, setCreateServiceType] = useRefreshState('project.createServiceType', 'Web Development');
  const [createAssigneeId, setCreateAssigneeId] = useRefreshState('project.createAssigneeId', '');
  const [assignmentServiceTypes, setAssignmentServiceTypes] = useRefreshState('project.assignmentServiceTypes', {});

  const openCreate = () => {
    setSelectedClientId('');
    setOtherClientName('');
    setClientCompany('');
    setClientEmail('');
    setCreateAssigneeId('');
    setCreateServiceType('Web Development');
    setShowCreate(true);
    if (canSubmit) {
      apiRequest('/projects/clients', { cache: 'no-store' })
        .then(({ clients: list }) => setRegisteredClients(list || []))
        .catch((error) => {
          setRegisteredClients([]);
          setErrorMessage(error.message || 'Could not load registered client accounts.');
        });
    }
  };

  useEffect(() => {
    if (!isAdmin) return;
    apiRequest('/projects/assignees').then(({ employees: list }) => setEmployees(list || [])).catch((error) => setErrorMessage(error.message || 'Could not load employee accounts.'));
  }, [isAdmin]);

  useEffect(() => {
    if (!canSubmit) return;
    apiRequest('/projects/clients', { cache: 'no-store' })
      .then(({ clients: list }) => setRegisteredClients(list || []))
      .catch(() => setRegisteredClients([]));
  }, [canSubmit]);

  const loadProjects = useCallback(async () => {
    const version = ++listVersion.current;
    const { projects: latest } = await apiRequest('/projects', { cache: 'no-store' });
    if (version === listVersion.current) onProjectsChange(latest || []);
  }, [onProjectsChange]);

  useEffect(() => {
    if (!['admin', 'employee'].includes(session?.role)) return undefined;
    void loadProjects().catch((error) => setErrorMessage(error.message || 'Could not load projects.'));
    const timer = window.setInterval(() => loadProjects().catch(() => {}), 15000);
    return () => {
      window.clearInterval(timer);
      listVersion.current += 1;
    };
  }, [loadProjects, session?.role]);

  const visibleProjects = useMemo(() => projects.filter((project) => {
    const phrase = `${project.title} ${project.clientName} ${project.clientCompany} ${project.clientEmail} ${project.assignedTo?.name || ''} ${project.createdBy?.name || ''}`.toLowerCase();
    return (!search || phrase.includes(search.toLowerCase())) && matchesStage(project, statusFilter);
  }), [projects, search, statusFilter]);

  const refresh = async () => {
    setRefreshing(true);
    try { await loadProjects(); }
    finally { setRefreshing(false); }
  };

  const deleteProject = async (project) => {
    if (!isAdmin || deletingId || busyId) return;
    const confirmed = await confirmAction({
      tone: 'delete', title: 'Delete project?', actionLabel: 'Delete project',
      message: `Permanently delete “${project.title}” for ${project.clientCompany || project.clientName}? This removes the assignment, submission and activity history. This cannot be undone.`,
    });
    if (!confirmed) return;
    setDeletingId(project._id);
    setNotice('');
    try {
      await apiRequest(`/projects/${project._id}`, { method: 'DELETE' });
      setNotice(`Deleted “${project.title}”.`);
    } catch (error) {
      setErrorMessage(error.message || 'Could not delete this project.');
      if (error.code !== 'PROJECT_NOT_FOUND') return;
    } finally {
      setDeletingId('');
    }

    // Ignore any list response started before the project was removed.
    listVersion.current += 1;
    onProjectsChange((current) => current.filter((item) => item._id !== project._id));
  };

  const createProject = async (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const payload = Object.fromEntries(['title', 'description', 'serviceType', 'clientName', 'clientCompany', 'clientEmail', 'dueDate'].map((key) => [key, String(form.get(key) || '').trim()]));
    payload.clientId = selectedClientId && selectedClientId !== 'other' ? selectedClientId : null;
    payload.estimatedValue = Number(form.get('estimatedValue') || 0);
    const employeeId = String(form.get('assignedTo') || '');
    setSubmitting(true); setNotice('');
    let savedProject = false;
    try {
      const { project } = await apiRequest('/projects', { method: 'POST', body: JSON.stringify(payload) });
      savedProject = true;
      if (isAdmin && employeeId) {
        const assigned = await apiRequest(`/projects/${project._id}/assign`, { method: 'PATCH', body: JSON.stringify({ employeeId }) });
        project.assignedTo = assigned.project.assignedTo;
        project.status = assigned.project.status;
        project.events = assigned.project.events;
        project.updatedAt = assigned.project.updatedAt;
      }
      setShowCreate(false);
      setNotice(isAdmin ? 'Project created and saved to MongoDB.' : 'Project submitted to the admin for review.');
      await refresh();
    } catch (error) { if (savedProject) await refresh().catch(() => {}); setErrorMessage(error.message || 'Could not save this project.'); }
    finally { setSubmitting(false); }
  };

  const assignProject = async (project, employeeId, serviceType) => {
    if (!employeeId) return;
    setBusyId(project._id); setNotice('');
    try {
      await apiRequest(`/projects/${project._id}/assign`, { method: 'PATCH', body: JSON.stringify({ employeeId, serviceType }) });
      await refresh();
      setNotice(`Assigned “${project.title}” and recorded the assignment time.`);
    } catch (error) { setErrorMessage(error.message || 'Could not assign this project.'); }
    finally { setBusyId(''); }
  };

  const changeStatus = async (project, status, message = '') => {
    setBusyId(project._id); setNotice('');
    try {
      await apiRequest(`/projects/${project._id}/status`, { method: 'PATCH', body: JSON.stringify({ status, message }) });
      await refresh();
      setNotice(`Project updated to ${status}.`);
      setRevisionProject(null);
    } catch (error) { setErrorMessage(error.message || 'Could not update the project.'); }
    finally { setBusyId(''); }
  };

  const submitWork = async (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setSubmitting(true); setNotice('');
    try {
      await apiRequest(`/projects/${submitProject._id}/submit`, { method: 'PATCH', body: JSON.stringify({ notes: String(form.get('notes') || '').trim(), deliverableUrl: String(form.get('deliverableUrl') || '').trim() }) });
      setSubmitProject(null);
      await refresh();
      setNotice('Your work has been submitted to the admin with a timestamp.');
    } catch (error) { setErrorMessage(error.message || 'Could not submit your work.'); }
    finally { setSubmitting(false); }
  };

  const submitProgress = async (event) => {
    event.preventDefault();
    const message = String(new FormData(event.currentTarget).get('message') || '').trim();
    setSubmitting(true); setNotice('');
    try {
      await apiRequest(`/projects/${progressProject._id}/progress`, { method: 'PATCH', body: JSON.stringify({ message }) });
      setProgressProject(null);
      await refresh();
      setNotice('Progress update saved to the project activity history.');
    } catch (error) { setErrorMessage(error.message || 'Could not save the progress update.'); }
    finally { setSubmitting(false); }
  };

  const activeEmployees = employees.filter((employee) => employee.status === 'Active');
  const createAssignees = activeEmployees.filter((employee) => employeeMatchesService(employee, createServiceType));

  return <>
    <div className="crm-page-heading"><div><div className="crm-eyebrow">CLIENT WORK · OWNERSHIP · DELIVERY</div><h1>{allProjects ? 'Sales pipeline' : 'Projects'}</h1><p>{isAdmin ? 'Review incoming work, assign the right team, and monitor every handoff.' : canSubmit ? 'Submit client opportunities for admin review and track their progress.' : 'Review your assigned projects, record progress, and submit completed work.'}</p></div><div className="crm-project-heading-actions"><button className="crm-secondary-button" type="button" onClick={() => refresh().catch((error) => setErrorMessage(error.message || 'Could not refresh projects.'))} disabled={refreshing}><RefreshCw size={15} className={refreshing ? 'crm-project-refreshing' : ''} />Refresh</button>{canSubmit && <button className="crm-primary-button" type="button" onClick={openCreate}><Plus size={17} />{isAdmin ? 'Create project' : 'Submit client project'}</button>}</div></div>
    {confirmation}
    <PortalAlert title="Project update" message={notice} tone="success" onDismiss={() => setNotice('')} />
    <PortalAlert title="Project update failed" message={errorMessage} onDismiss={() => setErrorMessage('')} />
    <section className="crm-panel crm-full-panel crm-project-panel">
      <div className="crm-project-toolbar"><div><h2>{allProjects ? 'All projects' : isSales(session) ? 'Your submissions and assignments' : 'Projects assigned to you'} <span className="crm-count-pill">{visibleProjects.length}</span></h2><p>Every action is stored with the acting account and exact time.</p></div><label className="crm-search"><Search size={16} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search projects or clients…" /></label></div>
      <div className="crm-project-filters">
        {['All', ...(allProjects ? ['Open'] : []), ...STATUS_OPTIONS].map((status) => (
          <button className={statusFilter === status ? 'active' : ''} key={status} onClick={() => setStatusFilter(status)} type="button">
            {status} <span>{projects.filter((project) => matchesStage(project, status)).length}</span>
          </button>
        ))}
      </div>
      <div className="crm-project-list">{visibleProjects.length ? visibleProjects.map((project) => {
        const assignedToMe = String(project.assignedTo?.userId || '') === String(session?.id || '');
        const isOverdue = indiaDateKey(new Date(project.dueDate)) < indiaDateKey(new Date()) && !['Completed', 'Declined'].includes(project.status);
        const assignmentTeam = assignmentServiceTypes[project._id] || (project.serviceType === 'Other' ? 'Web Development' : project.serviceType);
        return <article className="crm-project-card" key={project._id}>
          <div className="crm-project-card-heading"><div><span className={`crm-project-status status-${project.status.toLowerCase().replaceAll(' ', '-')}`}><i />{project.status}</span><h3>{project.title}</h3><p>{project.clientCompany ? `${project.clientCompany} · ` : ''}{project.clientName}{project.clientEmail ? ` · ${project.clientEmail}` : ''}</p></div><strong>{money(project.estimatedValue)}</strong></div>
          <div className="crm-project-meta"><span><BriefcaseLabel />{project.serviceType}</span><span className={isOverdue ? 'is-overdue' : ''}><CalendarDays size={14} />Due {dateOnly(project.dueDate)}{isOverdue ? ' · Overdue' : ''}</span><span><Clock3 size={14} />Updated {dateTime(project.updatedAt)}</span></div>
          <div className="crm-project-ownership"><span><UserRound size={14} />Raised by <strong>{project.createdBy?.name || '—'}</strong>{project.createdBy?.employeeId ? ` · ${project.createdBy.employeeId}` : ''}{project.createdBy?.email ? ` · ${project.createdBy.email}` : ''}</span><span><UserRound size={14} />Assigned to <strong>{project.assignedTo?.name || 'Unassigned'}</strong>{project.assignedTo?.employeeId ? ` · ${project.assignedTo.employeeId}` : ''}{project.assignedTo?.email ? ` · ${project.assignedTo.email}` : ''}{project.assignedTo?.role ? ` · ${project.assignedTo.role}` : ''}{project.assignedTo?.department ? ` · ${project.assignedTo.department}` : ''}{project.assignedTo?.phone ? ` · ${project.assignedTo.phone}` : ''}{project.assignedAt ? ` · Assigned ${dateTime(project.assignedAt)}` : ''}</span></div>
          {project.submission?.submittedAt && <div className="crm-project-submission"><strong>Latest employee submission</strong><span>{project.submission.submittedBy?.name} · {dateTime(project.submission.submittedAt)}</span><p>{project.submission.notes}</p>{project.submission.deliverableUrl && <a href={project.submission.deliverableUrl} target="_blank" rel="noreferrer">Open deliverable <ExternalLink size={13} /></a>}</div>}
          <div className="crm-project-actions" inert={deletingId === project._id}><button className="crm-secondary-button" type="button" onClick={() => setSelected(project)}><Eye size={15} /> Activity & details</button>
            {isAdmin && <div className="crm-project-assignment"><label className="crm-project-assign">Delivery team<select value={assignmentTeam} disabled={busyId === project._id || ['Submitted', 'Completed', 'Declined'].includes(project.status)} onChange={(event) => setAssignmentServiceTypes((current) => ({ ...current, [project._id]: event.target.value }))}><option>Web Development</option><option>Digital Marketing</option></select></label><label className="crm-project-assign">{project.assignedTo ? 'Assign / reassign employee' : 'Choose employee'}<select value="" disabled={!activeEmployees.some((employee) => employeeMatchesService(employee, assignmentTeam)) || busyId === project._id || ['Submitted', 'Completed', 'Declined'].includes(project.status)} onChange={(event) => assignProject(project, event.target.value, assignmentTeam)}><option value="">{activeEmployees.some((employee) => employeeMatchesService(employee, assignmentTeam)) ? `Choose ${assignmentTeam} employee` : `No active ${assignmentTeam} employees`}</option>{activeEmployees.filter((employee) => employeeMatchesService(employee, assignmentTeam)).map((employee) => <option key={employee.id} value={employee.id}>{employee.name} · {employee.email}{employee.designation ? ` · ${employee.designation}` : ''}</option>)}</select></label></div>}
            {session?.role === 'employee' && assignedToMe && ['Assigned', 'Revision Requested'].includes(project.status) && <button className="crm-secondary-button" disabled={busyId === project._id} type="button" onClick={() => changeStatus(project, 'In Progress')}><ArrowUpRight size={15} /> Start work</button>}
            {session?.role === 'employee' && assignedToMe && project.status === 'In Progress' && <><button className="crm-secondary-button" type="button" onClick={() => setProgressProject(project)}><Activity size={15} /> Log progress</button><button className="crm-primary-button" type="button" onClick={() => setSubmitProject(project)}><Send size={15} /> Submit work</button></>}
            {isAdmin && project.status === 'Submitted' && <><button className="crm-secondary-button" type="button" onClick={() => setRevisionProject(project)}><RotateCcw size={15} /> Request revision</button><button className="crm-primary-button" disabled={busyId === project._id} type="button" onClick={() => changeStatus(project, 'Completed', 'Admin reviewed and accepted the submitted work.') }><Check size={15} /> Mark complete</button></>}
            {isAdmin && project.status === 'Pending Review' && <button className="crm-danger-button" disabled={busyId === project._id} type="button" onClick={() => changeStatus(project, 'Declined', 'Admin declined this submitted project.')}>Decline submission</button>}
            {isAdmin && (
              <button className="crm-danger-button crm-project-delete" type="button"
                aria-label={`Delete project ${project.title}`} disabled={Boolean(deletingId || busyId)}
                onClick={() => deleteProject(project)}>
                <Trash2 size={15} aria-hidden="true" />
                {deletingId === project._id ? 'Deleting…' : 'Delete project'}
              </button>
            )}
          </div>
        </article>;
      }) : <div className="crm-project-empty"><Activity size={22} /><strong>{projects.length ? 'No projects match these filters.' : isAdmin ? 'No projects yet.' : isSales(session) ? 'No projects submitted yet.' : 'No projects assigned to you yet.'}</strong><p>{canSubmit && !projects.length ? 'Create or submit a project to start tracking client work.' : 'New assignments and updates will appear here.'}</p></div>}</div>
    </section>

    {showCreate && canSubmit && <div className="crm-modal-backdrop" role="presentation"><section className="crm-modal crm-project-modal" role="dialog" aria-modal="true" aria-labelledby="create-project-title"><div className="crm-modal-heading"><div><div className="crm-eyebrow">PROJECT INTAKE</div><h2 id="create-project-title">{isAdmin ? 'Create client project' : 'Submit a client project'}</h2><p>{isAdmin ? 'Create and optionally assign the project to a delivery team member.' : 'Send the client requirement to admin for review and team assignment.'}</p></div><button className="crm-icon-button" type="button" onClick={() => setShowCreate(false)} aria-label="Close"><X size={18} /></button></div><RefreshForm draftKey="project.create" className="crm-contact-form" onSubmit={createProject}>
      <label>Project name<input name="title" required minLength="2" maxLength="180" placeholder="e.g. Company website redesign" /></label><label>Service team<select name="serviceType" required value={createServiceType} onChange={(event) => { setCreateServiceType(event.target.value); setCreateAssigneeId(''); }}><option>Web Development</option><option>Digital Marketing</option><option>Other</option></select></label>
      <label>Client contact name<select name="clientChoice" required value={selectedClientId} onChange={(event) => { const value = event.target.value; setSelectedClientId(value); const client = registeredClients.find((item) => item.id === value); setOtherClientName(''); setClientCompany(client?.company || ''); setClientEmail(client?.email || ''); }}><option value="" disabled>Select a registered client</option>{registeredClients.map((client) => <option key={client.id} value={client.id}>{client.name}{client.company ? ` · ${client.company}` : ''}</option>)}<option value="other">Others (unregistered client)</option></select></label>
      {selectedClientId === 'other' ? <label>Contact name<input name="clientName" required minLength="2" value={otherClientName} onChange={(event) => setOtherClientName(event.target.value)} placeholder="Client contact name" /></label> : <input type="hidden" name="clientName" value={registeredClients.find((client) => client.id === selectedClientId)?.name || ''} />}
      <label>Client company<input name="clientCompany" value={clientCompany} onChange={(event) => setClientCompany(event.target.value)} readOnly={Boolean(selectedClientId && selectedClientId !== 'other')} placeholder="Company or business name" /></label><label>Client email<input name="clientEmail" type="email" value={clientEmail} onChange={(event) => setClientEmail(event.target.value)} readOnly={Boolean(selectedClientId && selectedClientId !== 'other')} placeholder="client@company.com" /></label><label>Estimated project value (₹)<input name="estimatedValue" type="number" min="0" step="0.01" defaultValue="0" /></label>
      <label>Expected submission date<input name="dueDate" type="date" required min={new Date().toISOString().slice(0, 10)} defaultValue={todayInput()} /></label>{isAdmin && <label>Assign employee (optional)<select name="assignedTo" value={createAssigneeId} onChange={(event) => setCreateAssigneeId(event.target.value)}><option value="">Leave unassigned for now</option>{createAssignees.map((employee) => <option key={employee.id} value={employee.id}>{employee.name} · {employee.email}{employee.designation ? ` · ${employee.designation}` : ''}</option>)}</select><small>Only active employees matching the selected service team are listed.</small></label>}
      <label className="crm-form-wide">Project brief and client requirements<textarea name="description" rows="4" maxLength="10000" placeholder="Scope, goals, important requirements, and context…" /></label><div className="crm-form-actions"><button type="button" className="crm-secondary-button" onClick={() => setShowCreate(false)}>Cancel</button><button className="crm-primary-button" disabled={submitting} type="submit"><Plus size={15} />{submitting ? 'Saving…' : isAdmin ? 'Create project' : 'Submit to admin'}</button></div>
    </RefreshForm></section></div>}

    {submitProject && <div className="crm-modal-backdrop" role="presentation"><section className="crm-modal" role="dialog" aria-modal="true" aria-labelledby="submit-work-title"><div className="crm-modal-heading"><div><div className="crm-eyebrow">{submitProject.title}</div><h2 id="submit-work-title">Submit work to admin</h2><p>This creates a timestamped delivery record for the project.</p></div><button className="crm-icon-button" type="button" onClick={() => setSubmitProject(null)} aria-label="Close"><X size={18} /></button></div><RefreshForm draftKey={'project.submit.' + submitProject._id} className="crm-contact-form" onSubmit={submitWork}><label className="crm-form-wide">Work completed and handoff notes<textarea name="notes" rows="5" required minLength="2" maxLength="5000" placeholder="Summarize what is complete and anything the reviewer should know…" /></label><label className="crm-form-wide">Deliverable link (optional)<input name="deliverableUrl" type="url" maxLength="2000" placeholder="https://…" /></label><div className="crm-form-actions"><button type="button" className="crm-secondary-button" onClick={() => setSubmitProject(null)}>Cancel</button><button className="crm-primary-button" disabled={submitting} type="submit"><Send size={15} />{submitting ? 'Submitting…' : 'Submit for review'}</button></div></RefreshForm></section></div>}

    {progressProject && <div className="crm-modal-backdrop" role="presentation"><section className="crm-modal" role="dialog" aria-modal="true" aria-labelledby="progress-title"><div className="crm-modal-heading"><div><div className="crm-eyebrow">{progressProject.title}</div><h2 id="progress-title">Log a progress update</h2><p>Admins can see this note and its exact timestamp in the activity history.</p></div><button className="crm-icon-button" type="button" onClick={() => setProgressProject(null)} aria-label="Close"><X size={18} /></button></div><RefreshForm draftKey={'project.progress.' + progressProject._id} className="crm-contact-form" onSubmit={submitProgress}><label className="crm-form-wide">What are you working on?<textarea name="message" rows="4" required minLength="2" maxLength="2000" placeholder="Describe completed milestones, current work, blockers, or next steps…" /></label><div className="crm-form-actions"><button type="button" className="crm-secondary-button" onClick={() => setProgressProject(null)}>Cancel</button><button className="crm-primary-button" disabled={submitting} type="submit"><Activity size={15} />{submitting ? 'Saving…' : 'Save progress update'}</button></div></RefreshForm></section></div>}

    {revisionProject && isAdmin && <div className="crm-modal-backdrop" role="presentation"><section className="crm-modal" role="dialog" aria-modal="true" aria-labelledby="revision-title"><div className="crm-modal-heading"><div><div className="crm-eyebrow">{revisionProject.title}</div><h2 id="revision-title">Request a revision</h2><p>Tell the assigned employee what needs attention.</p></div><button className="crm-icon-button" type="button" onClick={() => setRevisionProject(null)} aria-label="Close"><X size={18} /></button></div><RefreshForm draftKey={'project.revision.' + revisionProject._id} className="crm-contact-form" onSubmit={(event) => { event.preventDefault(); const message = String(new FormData(event.currentTarget).get('message') || '').trim(); void changeStatus(revisionProject, 'Revision Requested', message); }}><label className="crm-form-wide">Revision notes<textarea name="message" required minLength="2" maxLength="2000" rows="4" placeholder="Describe the changes needed…" /></label><div className="crm-form-actions"><button type="button" className="crm-secondary-button" onClick={() => setRevisionProject(null)}>Cancel</button><button className="crm-primary-button" type="submit"><RotateCcw size={15} />Send revision request</button></div></RefreshForm></section></div>}

    {selected && <ProjectDetails project={selected} onClose={() => setSelected(null)} />}
  </>;
}

function BriefcaseLabel() { return <BriefcaseBusiness size={14} />; }

function ProjectDetails({ project, onClose }) {
  return <div className="crm-modal-backdrop" role="presentation"><section className="crm-modal crm-project-details-modal" role="dialog" aria-modal="true" aria-labelledby="project-details-title"><div className="crm-modal-heading"><div><div className="crm-eyebrow">PROJECT HISTORY · {project.status}</div><h2 id="project-details-title">{project.title}</h2><p>{project.clientCompany ? `${project.clientCompany} · ` : ''}{project.clientName}</p></div><button className="crm-icon-button" type="button" onClick={onClose} aria-label="Close"><X size={18} /></button></div><div className="crm-project-detail-grid"><div><span>Service team</span><strong>{project.serviceType}</strong></div><div><span>Estimated value</span><strong>{money(project.estimatedValue)}</strong></div><div><span>Expected submission</span><strong>{dateOnly(project.dueDate)}</strong></div><div><span>Assigned employee</span><strong>{project.assignedTo?.name || 'Not assigned'}</strong><small>{project.assignedTo?.employeeId || ''}</small><small>{[project.assignedTo?.role, project.assignedTo?.department].filter(Boolean).join(' · ')}</small><small>{project.assignedTo?.email || ''}</small><small>{project.assignedTo?.phone || ''}</small><small>{project.assignedAt ? `Assigned ${dateTime(project.assignedAt)}` : ''}</small></div><div><span>Submitted by</span><strong>{project.createdBy?.name}</strong><small>{project.createdBy?.employeeId || ''}</small><small>{project.createdBy?.email}</small></div><div><span>Created</span><strong>{dateTime(project.createdAt)}</strong></div></div>{project.description && <div className="crm-project-full-description"><strong>Project brief</strong><p>{project.description}</p></div>}{project.submission?.submittedAt && <div className="crm-project-full-description"><strong>Latest submission · {dateTime(project.submission.submittedAt)}</strong><p>{project.submission.notes}</p>{project.submission.deliverableUrl && <a href={project.submission.deliverableUrl} target="_blank" rel="noreferrer">Open deliverable <ExternalLink size={13} /></a>}</div>}<div className="crm-project-timeline-heading"><h3>Activity history</h3><span>{project.events?.length || 0} events</span></div><ol className="crm-project-timeline">{(project.events || []).slice().reverse().map((item, index) => <li key={`${item.createdAt}-${index}`}><span className="crm-project-event-dot" /><div><strong>{item.action.replaceAll('_', ' ')}</strong><p>{item.message}</p><small>{item.actor?.name}{item.actor?.employeeId ? ` · ${item.actor.employeeId}` : ''}{item.actor?.role ? ` · ${item.actor.role}` : ''}{item.actor?.email ? ` · ${item.actor.email}` : ''} · {dateTime(item.createdAt)}</small></div></li>)}</ol></section></div>;
}
