'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Image from 'next/image';
import Logo from '@/components/ui/Logo';
import {
  Activity, ArrowUpRight, BriefcaseBusiness, Building2, CalendarDays, GraduationCap, Landmark,
  Check, ChevronDown, CircleDollarSign, ClipboardList, LayoutDashboard,
  Download, Eye, FileText, LogOut, Menu, MoreHorizontal, Pencil, Plus, Search, Settings, Settings2, Trash2, Users, UserRoundPlus, UserX, X,
} from 'lucide-react';
import { clearPortalSession, getPortalSession } from '@/lib/portalAuth';
import { apiRequest } from '@/lib/api/client';
import PasswordInput from '@/components/ui/PasswordInput';
import BlogManagement from '@/components/portal/BlogManagement';
import PackageCatalog from '@/components/portal/PackageCatalog';
import QuoteManagement from '@/components/portal/QuoteManagement';

const STORAGE_KEY = 'beltus-crm-data-v1';
const sections = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'packages', label: 'Packages', icon: CircleDollarSign },
  { id: 'quotes', label: 'Quotes', icon: FileText },
  { id: 'contacts', label: 'Contacts', icon: Users },
  { id: 'employees', label: 'Employees', icon: UserRoundPlus },
  { id: 'clients', label: 'Clients', icon: Building2 },
  { id: 'leads', label: 'Sales pipeline', icon: BriefcaseBusiness },
  { id: 'tasks', label: 'Tasks & follow-ups', icon: ClipboardList },
  { id: 'blog', label: 'Blog Management', icon: FileText },
  { id: 'settings', label: 'Settings', icon: Settings },
];

const initialData = {
  contacts: [
    { id: 'c1', name: 'Ananya Sen', company: 'Northstar Learning', email: 'ananya@northstar.in', phone: '+91 98300 11021', status: 'Customer', source: 'Website', initials: 'AS', color: 'orange' },
    { id: 'c2', name: 'Rahul Mehta', company: 'Mehta & Co.', email: 'rahul@mehtaco.in', phone: '+91 98740 22418', status: 'Lead', source: 'Referral', initials: 'RM', color: 'blue' },
    { id: 'c3', name: 'Priya Das', company: 'Greenfield Health', email: 'priya@greenfield.in', phone: '+91 98310 65102', status: 'Lead', source: 'Website', initials: 'PD', color: 'purple' },
    { id: 'c4', name: 'Sourav Ghosh', company: 'UrbanStay Hotels', email: 'sourav@urbanstay.in', phone: '+91 99030 77214', status: 'Customer', source: 'Partner', initials: 'SG', color: 'green' },
    { id: 'c5', name: 'Mira Kapoor', company: 'Kapoor Retail', email: 'mira@kapoorretail.in', phone: '+91 98302 90234', status: 'Lead', source: 'LinkedIn', initials: 'MK', color: 'pink' },
  ],
  leads: [
    { id: 'l1', company: 'Northstar Learning', contact: 'Ananya Sen', title: 'School management platform', value: 185000, stage: 'Proposal', updated: 'Today' },
    { id: 'l2', company: 'Mehta & Co.', contact: 'Rahul Mehta', title: 'Website redesign', value: 95000, stage: 'Qualified', updated: 'Yesterday' },
    { id: 'l3', company: 'Greenfield Health', contact: 'Priya Das', title: 'Patient booking portal', value: 240000, stage: 'New', updated: '2 days ago' },
    { id: 'l4', company: 'UrbanStay Hotels', contact: 'Sourav Ghosh', title: 'Booking system support', value: 68000, stage: 'Won', updated: 'Nov 18' },
    { id: 'l5', company: 'Kapoor Retail', contact: 'Mira Kapoor', title: 'E-commerce storefront', value: 150000, stage: 'Qualified', updated: 'Nov 17' },
  ],
  tasks: [
    { id: 't1', title: 'Follow up on proposal', related: 'Northstar Learning · Ananya Sen', date: 'Today', done: false, priority: 'High' },
    { id: 't2', title: 'Schedule discovery call', related: 'Greenfield Health · Priya Das', date: 'Today', done: false, priority: 'Normal' },
    { id: 't3', title: 'Send project brief', related: 'Mehta & Co. · Rahul Mehta', date: 'Tomorrow', done: false, priority: 'Normal' },
    { id: 't4', title: 'Check in after launch', related: 'UrbanStay Hotels · Sourav Ghosh', date: 'Nov 27', done: true, priority: 'Low' },
  ],
  employees: [],
  settings: { displayName: 'Beltus Admin', jobTitle: 'Workspace Admin', phone: '', avatar: '' },
};

const money = (amount) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(amount);
const todayLabel = new Intl.DateTimeFormat('en-IN', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date());

function readEmployeeForm(form) {
  const readComponents = (labelName, amountName) => {
    const labels = form.getAll(labelName);
    const amounts = form.getAll(amountName);
    return labels.map((label, index) => ({ label: String(label).trim(), amount: Number(amounts[index] || 0) })).filter((item) => item.label);
  };
  const qualificationNames = form.getAll('qualificationName');
  const qualifications = qualificationNames.map((name, index) => ({
    qualification: String(name).trim(),
    institution: String(form.getAll('qualificationInstitution')[index] || '').trim(),
    passingYear: String(form.getAll('qualificationYear')[index] || ''),
    documentName: String(form.getAll('qualificationDocumentName')[index] || form.getAll('qualificationExistingDocument')[index] || ''),
    documentPublicId: String(form.getAll('qualificationDocumentPublicId')[index] || ''),
    documentFormat: String(form.getAll('qualificationDocumentFormat')[index] || ''),
    documentResourceType: String(form.getAll('qualificationDocumentResourceType')[index] || ''),
  })).filter((item) => item.qualification || item.institution || item.passingYear || item.documentName);
  const basicSalary = Number(form.get('basicSalary') || 0);
  return {
    name: String(form.get('name')).trim(),
    email: String(form.get('email')).trim().toLowerCase(),
    phone: String(form.get('phone')).trim(),
    dob: String(form.get('dob')),
    gender: String(form.get('gender')),
    department: String(form.get('department')).trim(),
    designation: String(form.get('designation')).trim(),
    joiningDate: String(form.get('joiningDate')),
    employmentType: String(form.get('employmentType')),
    address: String(form.get('address')).trim(),
    emergencyName: String(form.get('emergencyName')).trim(),
    emergencyPhone: String(form.get('emergencyPhone')).trim(),
    salary: String(basicSalary),
    basicSalary,
    pfRate: Number(form.get('pfRate') || 0),
    esiRate: Number(form.get('esiRate') || 0),
    allowances: readComponents('allowanceLabel', 'allowanceAmount'),
    deductions: readComponents('deductionLabel', 'deductionAmount'),
    nationality: String(form.get('nationality')),
    religion: String(form.get('religion')),
    category: String(form.get('category')),
    maritalStatus: String(form.get('maritalStatus')),
    bankAccountHolder: String(form.get('bankAccountHolder')).trim(),
    bankName: String(form.get('bankName')).trim(),
    ifscCode: String(form.get('ifscCode')).trim().toUpperCase(),
    bankAccountNumber: String(form.get('bankAccountNumber')).trim(),
    panNumber: String(form.get('panNumber')).trim().toUpperCase(),
    pfAccountNumber: String(form.get('pfAccountNumber')).trim(),
    uan: String(form.get('uan')).trim(),
    qualifications,
  };
}

export default function PortalDashboard() {
  const router = useRouter();
  const [session, setSession] = useState(null);
  const [employeeProfile, setEmployeeProfile] = useState(null);
  const [data, setData] = useState(initialData);
  const [clients, setClients] = useState([]);
  const [section, setSection] = useState('overview');
  const [query, setQuery] = useState('');
  const [showAdd, setShowAdd] = useState(false);
  const [showEmployeeForm, setShowEmployeeForm] = useState(false);
  const [showClientForm, setShowClientForm] = useState(false);
  const [editingClient, setEditingClient] = useState(null);
  const [selectedEmployee, setSelectedEmployee] = useState(null);
  const [editingEmployee, setEditingEmployee] = useState(null);
  const [openEmployeeActions, setOpenEmployeeActions] = useState(null);
  const [employeeQuery, setEmployeeQuery] = useState('');
  const [employeeNotice, setEmployeeNotice] = useState('');
  const [mobileNav, setMobileNav] = useState(false);
  const [ready, setReady] = useState(false);
  const contentRef = useRef(null);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const user = await getPortalSession();
        if (!active) return;
        setSession(user);
        if (user.role === 'employee') setEmployeeProfile(user.employeeProfile || {});
        let saved = null;
        const storageKey = user.role === 'employee' ? `${STORAGE_KEY}:employee:${user.id}` : STORAGE_KEY;
        try { saved = JSON.parse(window.localStorage.getItem(storageKey) || 'null'); } catch { /* Keep the starter CRM data if local data is unreadable. */ }
        let employees = [];
        if (user.role === 'admin') {
          const result = await apiRequest('/employees');
          employees = result.employees;
          const clientResult = await apiRequest('/clients');
          if (!active) return;
          setClients(clientResult.clients);
        } else if (user.role === 'employee') {
          const clientResult = await apiRequest('/quotes/clients');
          if (!active) return;
          setClients(clientResult.clients || []);
        }
        if (!active) return;
        if (user.role === 'employee') {
          setData({
            ...initialData,
            contacts: [],
            leads: [],
            tasks: [],
            employees: [],
            settings: {
              ...initialData.settings,
              ...(saved?.settings || {}),
              displayName: saved?.settings?.displayName || user.name,
              jobTitle: saved?.settings?.jobTitle || user.employeeProfile?.designation || 'Employee',
              phone: saved?.settings?.phone || user.employeeProfile?.phone || '',
              avatar: user.profileImage || saved?.settings?.avatar || '',
            },
          });
        } else if (saved?.contacts && saved?.leads && saved?.tasks) {
          setData({ ...initialData, ...saved, employees, settings: { ...initialData.settings, ...(saved.settings || {}), avatar: user.profileImage || saved.settings?.avatar || '' } });
        } else setData((current) => ({ ...current, employees, settings: { ...current.settings, avatar: user.profileImage || current.settings.avatar || '' } }));
        setReady(true);
      } catch {
        if (active) router.replace('/login');
      }
    })();
    return () => { active = false; };
  }, [router]);

  useEffect(() => {
    if (ready) {
      const { employees: _employees, ...localData } = data;
      const storageKey = session?.role === 'employee' ? `${STORAGE_KEY}:employee:${session.id}` : STORAGE_KEY;
      window.localStorage.setItem(storageKey, JSON.stringify(localData));
    }
  }, [data, ready, session]);

  useEffect(() => {
    contentRef.current?.scrollTo({ top: 0, behavior: 'auto' });
  }, [section]);

  const filteredContacts = useMemo(() => data.contacts.filter((person) => `${person.name} ${person.company} ${person.email} ${person.status}`.toLowerCase().includes(query.toLowerCase())), [data.contacts, query]);
  const openLeads = data.leads.filter((lead) => lead.stage !== 'Won' && lead.stage !== 'Lost');
  const pipelineValue = openLeads.reduce((sum, lead) => sum + lead.value, 0);
  const completeTask = (id) => setData((current) => ({ ...current, tasks: current.tasks.map((task) => task.id === id ? { ...task, done: !task.done } : task) }));
  const updateStage = (id, stage) => setData((current) => ({ ...current, leads: current.leads.map((lead) => lead.id === id ? { ...lead, stage } : lead) }));
  const addContact = (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const name = String(form.get('name')).trim();
    const company = String(form.get('company')).trim();
    const email = String(form.get('email')).trim();
    const colors = ['orange', 'blue', 'purple', 'green', 'pink'];
    const person = { id: `c${Date.now()}`, name, company, email, phone: String(form.get('phone') || '').trim(), status: 'Lead', source: 'Added manually', initials: name.split(/\s+/).map((part) => part[0]).join('').slice(0, 2).toUpperCase(), color: colors[data.contacts.length % colors.length] };
    setData((current) => ({ ...current, contacts: [person, ...current.contacts] }));
    setShowAdd(false);
    setQuery('');
    setSection('contacts');
  };

  const addEmployee = async (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const payload = readEmployeeForm(form);
    payload.password = String(form.get('password'));
    let employee;
    try { ({ employee } = await apiRequest('/employees', { method: 'POST', body: JSON.stringify(payload) })); }
    catch (error) {
      const message = error.message || 'Could not create employee account.';
      setEmployeeNotice(message);
      return message;
    }
    setData((current) => ({ ...current, employees: [employee, ...current.employees] }));
    setShowEmployeeForm(false);
    const emailStatus = employee.offerLetterEmail?.status;
    const offerLetterMessage = emailStatus === 'failed'
      ? ' The employee was created, but the offer letter email could not be queued. Open the profile to retry.'
      : ' The offer letter email is queued; check its delivery status in the employee profile.';
    setEmployeeNotice(`Created ${employee.employeeId}. Share the employee ID and initial password securely.${offerLetterMessage}`);
    return '';
  };

  const saveClient = async (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const payload = Object.fromEntries(['name', 'company', 'email', 'phone', 'service', 'notes'].map((key) => [key, String(form.get(key) || '').trim()]));
    payload.password = String(form.get('password') || '');
    if (!payload.password && editingClient) delete payload.password;
    try {
      if (editingClient) {
        const { client } = await apiRequest(`/clients/${editingClient.id}`, { method: 'PATCH', body: JSON.stringify(payload) });
        setClients((current) => current.map((item) => item.id === client.id ? client : item));
        setEmployeeNotice(`Updated client ${client.clientId}.`);
      } else {
        const { client } = await apiRequest('/clients', { method: 'POST', body: JSON.stringify(payload) });
        setClients((current) => [client, ...current]);
        setEmployeeNotice(`Created client ${client.clientId}. Share the ID and password with the client securely.`);
      }
      setShowClientForm(false);
      setEditingClient(null);
    } catch (error) { setEmployeeNotice(error.message || 'Could not save client account.'); }
  };

  const setClientStatus = async (client) => {
    const status = client.status === 'Active' ? 'Inactive' : 'Active';
    try {
      const { client: updated } = await apiRequest(`/clients/${client.id}`, { method: 'PATCH', body: JSON.stringify({ status }) });
      setClients((current) => current.map((item) => item.id === client.id ? updated : item));
    } catch (error) { setEmployeeNotice(error.message || 'Could not update client status.'); }
  };

  const deleteClient = async (client) => {
    if (!window.confirm(`Delete client account ${client.clientId} for ${client.name}?`)) return;
    try {
      await apiRequest(`/clients/${client.id}`, { method: 'DELETE' });
      setClients((current) => current.filter((item) => item.id !== client.id));
      setEmployeeNotice(`Deleted client ${client.clientId}.`);
    } catch (error) { setEmployeeNotice(error.message || 'Could not delete client.'); }
  };

  const updateEmployee = async (event) => {
    event.preventDefault();
    if (!editingEmployee) return;
    const form = new FormData(event.currentTarget);
    const updates = readEmployeeForm(form);
    const password = String(form.get('password') || '');
    if (password) updates.password = password;
    let employee;
    try { ({ employee } = await apiRequest(`/employees/${editingEmployee.id}`, { method: 'PATCH', body: JSON.stringify(updates) })); }
    catch (error) {
      const message = error.message || 'Could not update employee account.';
      setEmployeeNotice(message);
      return message;
    }
    setData((current) => ({ ...current, employees: current.employees.map((item) => item.id === editingEmployee.id ? employee : item) }));
    setEmployeeNotice(`Updated ${editingEmployee.employeeId}.`);
    setEditingEmployee(null);
    setShowEmployeeForm(false);
    return '';
  };

  const refreshEmployeeProfile = useCallback(async (employeeId) => {
    try {
      const { employee } = await apiRequest(`/employees/${employeeId}`);
      setSelectedEmployee(employee);
      setData((current) => ({ ...current, employees: current.employees.map((item) => item.id === employee.id ? employee : item) }));
      if (employee.offerLetterEmail?.status === 'sent') setEmployeeNotice(`Offer letter sent successfully to ${employee.email}.`);
      if (employee.offerLetterEmail?.status === 'failed') setEmployeeNotice(`Offer letter delivery failed for ${employee.employeeId}. Review the status in this profile and retry.`);
      return employee;
    } catch (error) {
      setEmployeeNotice(error.message || 'Could not refresh offer letter delivery status.');
      return null;
    }
  }, []);

  const resendOfferLetter = useCallback(async (employee) => {
    try {
      const { employee: updated } = await apiRequest(`/employees/${employee.id}/offer-letter/resend`, { method: 'POST' });
      setSelectedEmployee(updated);
      setData((current) => ({ ...current, employees: current.employees.map((item) => item.id === updated.id ? updated : item) }));
      setEmployeeNotice(updated.offerLetterEmail?.status === 'pending' ? `Offer letter resend queued for ${updated.employeeId}.` : `Offer letter could not be queued for ${updated.employeeId}.`);
      return updated;
    } catch (error) {
      setEmployeeNotice(error.message || 'Could not resend the offer letter.');
      return null;
    }
  }, []);

  const toggleEmployeeStatus = (employee) => {
    const status = employee.status === 'Active' ? 'Inactive' : 'Active';
    apiRequest(`/employees/${employee.id}`, { method: 'PATCH', body: JSON.stringify({ status }) })
      .then(({ employee: updated }) => {
        setData((current) => ({ ...current, employees: current.employees.map((item) => item.id === employee.id ? updated : item) }));
        setEmployeeNotice(`${employee.employeeId} is now ${status.toLowerCase()}.`);
        setOpenEmployeeActions(null);
      }).catch((error) => setEmployeeNotice(error.message || 'Could not update employee status.'));
  };

  const deleteEmployee = (employee) => {
    if (!window.confirm(`Delete ${employee.name} (${employee.employeeId})? This cannot be undone.`)) return;
    apiRequest(`/employees/${employee.id}`, { method: 'DELETE' })
      .then(() => {
        setData((current) => ({ ...current, employees: current.employees.filter((item) => item.id !== employee.id) }));
        setEmployeeNotice(`Deleted ${employee.employeeId}.`);
        setOpenEmployeeActions(null);
      }).catch((error) => setEmployeeNotice(error.message || 'Could not delete employee.'));
  };

  const filteredEmployees = data.employees.filter((employee) => `${employee.name} ${employee.employeeId} ${employee.email} ${employee.department} ${employee.designation}`.toLowerCase().includes(employeeQuery.toLowerCase()));
  const updateSettings = (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setData((current) => ({ ...current, settings: { ...current.settings, displayName: String(form.get('displayName')).trim(), jobTitle: String(form.get('jobTitle')).trim(), phone: String(form.get('phone')).trim() } }));
    setEmployeeNotice('Your profile settings have been saved.');
  };
  const updateAvatar = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) { setEmployeeNotice('Choose an image file for your profile photo.'); return; }
    if (file.size > 8 * 1024 * 1024) { setEmployeeNotice('Choose an image smaller than 8 MB.'); return; }
    try {
      const body = new FormData();
      body.append('file', file);
      const { asset } = await apiRequest('/uploads/profile-image', { method: 'POST', body });
      setData((current) => ({ ...current, settings: { ...current.settings, avatar: asset } }));
      setEmployeeNotice('Your Profile photo saved now');
    } catch (error) { setEmployeeNotice(error.message || 'Could not upload that image. Try again.'); }
    event.target.value = '';
  };
  const removeAvatar = async () => {
    try {
      await apiRequest('/uploads/profile-image', { method: 'DELETE' });
      setData((current) => ({ ...current, settings: { ...current.settings, avatar: '' } }));
      setEmployeeNotice('Profile photo removed from Cloudinary and your account.');
    } catch (error) { setEmployeeNotice(error.message || 'Could not remove the profile photo. Try again.'); }
  };

  const logout = async () => { await clearPortalSession().catch(() => {}); router.replace('/login'); };
  if (!ready) return <div className="crm-loading" role="status">Loading your CRM…</div>;
  if (session?.role === 'client') return <ClientPortal session={session} onLogout={logout} />;

  return (
    <div className="crm-shell">
      <aside className={`crm-sidebar ${mobileNav ? 'crm-sidebar-open' : ''}`}>
        <div className="crm-brand"><Logo href="/" showText={false} size={48} className="crm-brand-logo" /><span className="crm-brand-copy"><strong>Beltus</strong><span className="crm-brand-sub">{session?.role === 'admin' ? 'Admin Workspace' : 'CRM workspace'}</span></span></div>
        <div className="crm-workspace-label">WORKSPACE</div>
        <nav className="crm-nav" aria-label="CRM sections">
          {sections.filter(({ id }) => session?.role === 'admin' || ['overview', 'packages', 'quotes', 'settings'].includes(id)).map(({ id, label, icon: Icon }) => <button key={id} type="button" className={`crm-nav-item ${section === id ? 'active' : ''}`} onClick={() => { setSection(id); setMobileNav(false); }}><Icon size={17} />{label}{id === 'tasks' && <span className="crm-nav-count">{data.tasks.filter((task) => !task.done).length}</span>}</button>)}
        </nav>
        <div className="crm-sidebar-bottom"><div className="crm-user"><ProfileAvatar settings={data.settings} fallback={session?.email} /><span className="crm-user-detail"><strong>{data.settings.displayName}</strong><small>{session?.email}</small></span><button className="crm-icon-button crm-logout" type="button" onClick={logout} aria-label="Log out"><LogOut size={16} /></button></div></div>
      </aside>

      <main className="crm-main">
        <header className="crm-topbar"><button className="crm-icon-button crm-menu-button" type="button" onClick={() => setMobileNav(!mobileNav)} aria-label="Open navigation"><Menu size={19} /></button><div className="crm-breadcrumb">Workspace <span>/</span> <strong>{sections.find((item) => item.id === section)?.label}</strong></div><div className="crm-top-actions"><span className="crm-today"><CalendarDays size={15} />{todayLabel}</span><button type="button" className="crm-top-avatar" aria-label="Open profile settings" onClick={() => setSection('settings')}><ProfileAvatar settings={data.settings} fallback={session?.email} /></button></div></header>

        <div className="crm-content" ref={contentRef}>
          {section === 'overview' && session?.role === 'employee' && <EmployeeOverview employee={employeeProfile || {}} session={session} onOpenSettings={() => setSection('settings')} />}

          {section === 'overview' && session?.role === 'admin' && <>
            <div className="crm-page-heading"><div><div className="crm-eyebrow">YOUR BUSINESS AT A GLANCE</div><h1>Good day, {data.settings.displayName.split(/\s+/)[0]} <span>✦</span></h1><p>Here’s what’s happening with your customers and sales.</p></div><button className="crm-primary-button" onClick={() => setShowAdd(true)} type="button"><Plus size={17} /> Add contact</button></div>
            <div className="crm-stats-grid">
              <StatCard title="Total contacts" value={data.contacts.length} hint="People in your workspace" icon={Users} tone="peach" trend="Across all relationships" />
              <StatCard title="Open opportunities" value={openLeads.length} hint="Active sales conversations" icon={BriefcaseBusiness} tone="lavender" trend={`${data.leads.filter((lead) => lead.stage === 'Won').length} won so far`} />
              <StatCard title="Pipeline value" value={money(pipelineValue)} hint="Value of open deals" icon={CircleDollarSign} tone="mint" trend="Across active opportunities" />
              <StatCard title="Tasks to follow up" value={data.tasks.filter((task) => !task.done).length} hint="Keep the momentum going" icon={ClipboardList} tone="sky" trend={`${data.tasks.filter((task) => task.done).length} completed`} />
            </div>
            <div className="crm-overview-grid"><section className="crm-panel crm-pipeline-panel"><PanelHeading title="Sales pipeline" caption="Move opportunities through your sales process" action="View pipeline" onAction={() => setSection('leads')} /><div className="crm-stage-summary">{['New', 'Qualified', 'Proposal', 'Won'].map((stage) => { const deals = data.leads.filter((lead) => lead.stage === stage); const amount = deals.reduce((sum, lead) => sum + lead.value, 0); return <div className="crm-stage" key={stage}><span className={`crm-stage-dot stage-${stage.toLowerCase()}`} /> <span>{stage}</span><strong>{deals.length}</strong><small>{money(amount)}</small></div>; })}</div><div className="crm-deal-list">{openLeads.slice(0, 3).map((lead) => <div className="crm-deal-row" key={lead.id}><div className="crm-company-avatar">{lead.company.split(/\s+/).map((word) => word[0]).slice(0, 2).join('')}</div><div className="crm-deal-name"><strong>{lead.company}</strong><small>{lead.title}</small></div><span className={`crm-badge badge-${lead.stage.toLowerCase()}`}>{lead.stage}</span><strong className="crm-deal-value">{money(lead.value)}</strong></div>)}</div></section>
              <section className="crm-panel crm-tasks-panel"><PanelHeading title="Your follow-ups" caption="A little follow-through goes a long way" action="All tasks" onAction={() => setSection('tasks')} /><div className="crm-task-list">{data.tasks.slice(0, 4).map((task) => <TaskRow key={task.id} task={task} onToggle={completeTask} />)}</div><button className="crm-add-task" type="button" onClick={() => setSection('tasks')}><Plus size={15} /> View and manage tasks</button></section></div>
            <section className="crm-panel crm-contacts-panel"><PanelHeading title="Recent contacts" caption="The people behind your business" action="All contacts" onAction={() => setSection('contacts')} /><ContactTable contacts={data.contacts.slice(0, 4)} /></section>
            <div className="crm-local-note"><Settings2 size={15} /><span>Your CRM data is saved in this browser on this device.</span><button type="button" onClick={() => setData(initialData)}>Restore sample data</button></div>
          </>}

          {section === 'contacts' && <><div className="crm-page-heading"><div><div className="crm-eyebrow">RELATIONSHIP DIRECTORY</div><h1>Contacts</h1><p>Keep customer and prospect details easy to find.</p></div><button className="crm-primary-button" onClick={() => setShowAdd(true)} type="button"><Plus size={17} /> Add contact</button></div><section className="crm-panel crm-full-panel"><div className="crm-list-toolbar"><div><h2>All contacts <span className="crm-count-pill">{data.contacts.length}</span></h2><p>Search and manage the people in your CRM.</p></div><label className="crm-search"><Search size={16} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search contacts…" aria-label="Search contacts" /></label></div><ContactTable contacts={filteredContacts} /></section></>}

          {section === 'employees' && <>
            <div className="crm-page-heading"><div><div className="crm-eyebrow">YOUR TEAM DIRECTORY</div><h1>Employees</h1><p>Create employee profiles and manage their details.</p></div><button className="crm-primary-button" onClick={() => { setEditingEmployee(null); setShowEmployeeForm(true); }} type="button"><Plus size={17} /> Add employee</button></div>
            {employeeNotice && <div className="crm-employee-notice" role="status">{employeeNotice}<button type="button" onClick={() => setEmployeeNotice('')} aria-label="Dismiss notice"><X size={14} /></button></div>}
            <section className="crm-panel crm-full-panel"><div className="crm-list-toolbar"><div><h2>Team members <span className="crm-count-pill">{data.employees.length}</span></h2><p>Employee accounts and profile information.</p></div><label className="crm-search"><Search size={16} /><input value={employeeQuery} onChange={(event) => setEmployeeQuery(event.target.value)} placeholder="Search employees…" aria-label="Search employees" /></label></div>
              <div className="crm-table-wrap"><table className="crm-table"><thead><tr><th>EMPLOYEE</th><th>EMPLOYEE ID</th><th>DEPARTMENT</th><th>EMAIL</th><th>STATUS</th><th className="crm-actions-heading">ACTIONS</th></tr></thead>
                <tbody>{filteredEmployees.length ? filteredEmployees.map((employee) => <tr key={employee.id}>
                  <td><div className="crm-table-person"><span className="crm-avatar crm-avatar-orange">{employee.name.split(/\s+/).map((part) => part[0]).join('').slice(0, 2).toUpperCase()}</span><span><strong>{employee.name}</strong><small>{employee.designation}</small></span></div></td>
                  <td>{employee.employeeId}</td><td>{employee.department}</td><td><a href={`mailto:${employee.email}`}>{employee.email}</a></td>
                  <td><span className={`crm-contact-status ${employee.status === 'Active' ? 'customer' : 'inactive'}`}><i />{employee.status}</span></td>
                  <td className="crm-actions-cell"><div className="crm-employee-actions"><button className="crm-employee-actions-trigger" type="button" aria-label={`Actions for ${employee.name}`} aria-expanded={openEmployeeActions === employee.id} onClick={() => setOpenEmployeeActions((current) => current === employee.id ? null : employee.id)}><MoreHorizontal size={21} /></button>
                    {openEmployeeActions === employee.id && <div className="crm-employee-actions-menu" role="menu">
                      <button type="button" role="menuitem" onClick={() => { setSelectedEmployee(employee); setOpenEmployeeActions(null); }}>View Profile</button>
                      <button type="button" role="menuitem" onClick={() => { setEditingEmployee(employee); setShowEmployeeForm(true); setOpenEmployeeActions(null); }}><Pencil size={15} /> Edit Details</button>
                      <button className="warning" type="button" role="menuitem" onClick={() => toggleEmployeeStatus(employee)}><UserX size={15} /> {employee.status === 'Active' ? 'Deactivate Employee' : 'Activate Employee'}</button>
                      <button className="danger" type="button" role="menuitem" onClick={() => deleteEmployee(employee)}><Trash2 size={15} /> Delete Employee</button>
                    </div>}
                  </div></td>
                </tr>) : <tr><td colSpan="6" className="crm-empty">{data.employees.length ? 'No employees match your search.' : 'No employee profiles yet. Add your first team member to get started.'}</td></tr>}</tbody>
              </table></div>
            </section><div className="crm-private-note">Employee records may contain private personal information. Only enter details you need and use this demo with sample data.</div>
          </>}

          {section === 'clients' && <>
            <div className="crm-page-heading"><div><div className="crm-eyebrow">CLIENT ACCOUNTS</div><h1>Clients</h1><p>Create client login accounts and manage their access.</p></div><button className="crm-primary-button" onClick={() => { setEditingClient(null); setShowClientForm(true); }} type="button"><Plus size={17} /> Add client</button></div>
            {employeeNotice && <div className="crm-employee-notice" role="status">{employeeNotice}<button type="button" onClick={() => setEmployeeNotice('')} aria-label="Dismiss notice"><X size={14} /></button></div>}
            <section className="crm-panel crm-full-panel"><div className="crm-list-toolbar"><div><h2>Client accounts <span className="crm-count-pill">{clients.length}</span></h2><p>Each client receives a unique ID and private login.</p></div></div>
              <div className="crm-table-wrap"><table className="crm-table"><thead><tr><th>CLIENT</th><th>CLIENT ID</th><th>COMPANY</th><th>EMAIL</th><th>SERVICE</th><th>STATUS</th><th>ACTIONS</th></tr></thead><tbody>{clients.length ? clients.map((client) => <tr key={client.id}><td><div className="crm-table-person"><span className="crm-avatar crm-avatar-orange">{client.name.split(/\s+/).map((part) => part[0]).join('').slice(0, 2).toUpperCase()}</span><span><strong>{client.name}</strong><small>{client.phone || 'No phone added'}</small></span></div></td><td>{client.clientId}</td><td>{client.company}</td><td><a href={`mailto:${client.email}`}>{client.email}</a></td><td>{client.service || '—'}</td><td><span className={`crm-contact-status ${client.status === 'Active' ? 'customer' : 'inactive'}`}><i />{client.status}</span></td><td><div className="flex items-center gap-2"><button type="button" className="crm-secondary-button" onClick={() => { setEditingClient(client); setShowClientForm(true); }}>Edit</button><button type="button" className="crm-secondary-button" onClick={() => setClientStatus(client)}>{client.status === 'Active' ? 'Deactivate' : 'Activate'}</button><button type="button" className="crm-secondary-button" onClick={() => deleteClient(client)}>Delete</button></div></td></tr>) : <tr><td colSpan="7" className="crm-empty">No client accounts yet. Create the first client login to get started.</td></tr>}</tbody></table></div>
            </section>
          </>}

          {section === 'leads' && <><div className="crm-page-heading"><div><div className="crm-eyebrow">FROM FIRST HELLO TO CLOSED DEAL</div><h1>Sales pipeline</h1><p>{openLeads.length} open opportunities · {money(pipelineValue)} in active pipeline</p></div><button className="crm-primary-button" onClick={() => setShowAdd(true)} type="button"><Plus size={17} /> Add contact</button></div><div className="crm-pipeline-board">{['New', 'Qualified', 'Proposal', 'Won', 'Lost'].map((stage) => { const deals = data.leads.filter((lead) => lead.stage === stage); return <div className="crm-pipeline-column" key={stage}><div className="crm-column-heading"><span className={`crm-stage-dot stage-${stage.toLowerCase()}`} />{stage}<span>{deals.length}</span></div>{deals.map((lead) => <article className="crm-lead-card" key={lead.id}><div className="crm-lead-card-top"><small>{lead.company}</small><strong>{money(lead.value)}</strong></div><h3>{lead.title}</h3><p>{lead.contact}</p><div className="crm-lead-card-bottom"><span>{lead.updated}</span><label className="crm-stage-select"><select value={lead.stage} onChange={(event) => updateStage(lead.id, event.target.value)} aria-label={`Change stage for ${lead.company}`}><option>New</option><option>Qualified</option><option>Proposal</option><option>Won</option><option>Lost</option></select><ChevronDown size={13} /></label></div></article>)}</div>; })}</div></>}

          {section === 'tasks' && <><div className="crm-page-heading"><div><div className="crm-eyebrow">DON’T LET A GOOD CONVERSATION GO COLD</div><h1>Tasks & follow-ups</h1><p>{data.tasks.filter((task) => !task.done).length} tasks waiting for you.</p></div><button className="crm-primary-button" onClick={() => setData((current) => ({ ...current, tasks: [{ id: `t${Date.now()}`, title: 'New follow-up', related: 'Add contact details', date: 'Today', done: false, priority: 'Normal' }, ...current.tasks] }))} type="button"><Plus size={17} /> Add task</button></div><section className="crm-panel crm-full-panel"><div className="crm-list-toolbar"><div><h2>All follow-ups</h2><p>Mark a task complete when it’s taken care of.</p></div><span className="crm-task-progress">{data.tasks.filter((task) => task.done).length} of {data.tasks.length} done</span></div><div className="crm-task-list crm-task-list-full">{data.tasks.map((task) => <TaskRow key={task.id} task={task} onToggle={completeTask} />)}</div></section></>}

          {section === 'packages' && <PackageCatalog isAdmin={session?.role === 'admin'} />}

          {section === 'quotes' && ['admin', 'employee'].includes(session?.role) && <QuoteManagement role={session?.role} clients={clients} onOpenClients={session?.role === 'admin' ? () => setSection('clients') : undefined} />}

          {section === 'blog' && session?.role === 'admin' && <BlogManagement />}

          {section === 'settings' && <><div className="crm-page-heading"><div><div className="crm-eyebrow">MAKE YOUR WORKSPACE YOURS</div><h1>Profile settings</h1><p>Update the name, photo, and contact details shown in your workspace.</p></div></div>{employeeNotice && <div className="crm-employee-notice" role="status">{employeeNotice}<button type="button" onClick={() => setEmployeeNotice('')} aria-label="Dismiss notice"><X size={14} /></button></div>}<section className="crm-panel crm-settings-panel"><div className="crm-settings-title"><div><h2>Your profile</h2><p>These details appear in your CRM sidebar and dashboard greeting.</p></div></div><div className="crm-photo-editor"><ProfileAvatar settings={data.settings} fallback={session?.email} large /><div><strong>Profile photo</strong><p>Choose a photo to personalize your account.</p><label className="crm-secondary-button crm-upload-button">Upload photo<input type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/avif" onChange={updateAvatar} /></label>{data.settings.avatar && <button className="crm-remove-photo" type="button" onClick={removeAvatar}>Remove photo</button>}</div></div><form className="crm-settings-form" onSubmit={updateSettings}><label>Profile name<input name="displayName" required defaultValue={data.settings.displayName} key={`${section}-${data.settings.displayName}`} placeholder="Your name" /></label><label>Job title<input name="jobTitle" defaultValue={data.settings.jobTitle} key={`title-${data.settings.jobTitle}`} placeholder="e.g. Workspace Admin" /></label><label>Account email<input value={session?.email || ''} readOnly /><small>This is the email on your employee account.</small></label><label>Phone number<input name="phone" type="tel" defaultValue={data.settings.phone} key={`phone-${data.settings.phone}`} placeholder="+91 …" /></label><div className="crm-form-actions"><button className="crm-primary-button" type="submit">Save profile</button></div></form></section><section className="crm-panel crm-settings-panel crm-preferences"><h2>Workspace preferences</h2><p>{session?.role === 'admin' ? 'Contacts, leads, tasks, and workspace settings are saved in this browser. Employee accounts and profiles are stored in MongoDB.' : 'Your profile photo is saved to your account. Display preferences are saved on this device.'}</p>{session?.role === 'admin' && <button className="crm-secondary-button" type="button" onClick={() => { setData(initialData); setEmployeeNotice('CRM sample data and profile settings have been restored.'); }}>Restore sample data</button>}</section></>}
        </div>
      </main>
      {mobileNav && <button className="crm-mobile-scrim" aria-label="Close navigation" onClick={() => setMobileNav(false)} />}
      {showAdd && <div className="crm-modal-backdrop" role="presentation"><section className="crm-modal" role="dialog" aria-modal="true" aria-labelledby="add-contact-title"><div className="crm-modal-heading"><div><div className="crm-eyebrow">GROW YOUR RELATIONSHIPS</div><h2 id="add-contact-title">Add a contact</h2><p>Save a customer or prospect to your directory.</p></div><button className="crm-icon-button" type="button" onClick={() => setShowAdd(false)} aria-label="Close"><X size={18} /></button></div><form className="crm-contact-form" onSubmit={addContact}><label>Full name<input name="name" required placeholder="e.g. Aditi Roy" autoFocus /></label><label>Company<input name="company" required placeholder="e.g. Acme Studio" /></label><label>Email address<input name="email" type="email" required placeholder="name@company.com" /></label><label>Phone <span>(optional)</span><input name="phone" type="tel" placeholder="+91 …" /></label><div className="crm-form-actions"><button type="button" className="crm-secondary-button" onClick={() => setShowAdd(false)}>Cancel</button><button className="crm-primary-button" type="submit"><Plus size={16} /> Save contact</button></div></form></section></div>}
      {showEmployeeForm && <EmployeeForm key={editingEmployee?.id || 'new-employee'} employee={editingEmployee} onClose={() => { setShowEmployeeForm(false); setEditingEmployee(null); }} onSubmit={editingEmployee ? updateEmployee : addEmployee} />}
      {showClientForm && <ClientForm key={editingClient?.id || 'new-client'} client={editingClient} onClose={() => { setShowClientForm(false); setEditingClient(null); }} onSubmit={saveClient} />}
      {selectedEmployee && <EmployeeProfile employee={selectedEmployee} onClose={() => setSelectedEmployee(null)} onRefresh={refreshEmployeeProfile} onResend={resendOfferLetter} />}
    </div>
  );
}

function StatCard({ title, value, hint, icon: Icon, tone, trend }) { return <article className="crm-stat-card"><div className="crm-stat-top"><span>{title}</span><span className={`crm-stat-icon tone-${tone}`}><Icon size={18} /></span></div><strong className="crm-stat-value">{value}</strong><span className="crm-stat-hint">{hint}</span><div className="crm-stat-trend"><ArrowUpRight size={14} />{trend}</div></article>; }
function PanelHeading({ title, caption, action, onAction }) { return <div className="crm-panel-heading"><div><h2>{title}</h2><p>{caption}</p></div><button type="button" onClick={onAction}>{action}<ArrowUpRight size={14} /></button></div>; }
function ContactTable({ contacts }) { return <div className="crm-table-wrap"><table className="crm-table"><thead><tr><th>CONTACT</th><th>COMPANY</th><th>EMAIL</th><th>STATUS</th><th>SOURCE</th></tr></thead><tbody>{contacts.length ? contacts.map((person) => <tr key={person.id}><td><div className="crm-table-person"><span className={`crm-avatar crm-avatar-${person.color}`}>{person.initials}</span><span><strong>{person.name}</strong><small>{person.phone || 'Phone not added'}</small></span></div></td><td>{person.company}</td><td><a href={`mailto:${person.email}`}>{person.email}</a></td><td><span className={`crm-contact-status ${person.status === 'Customer' ? 'customer' : 'lead'}`}><i />{person.status}</span></td><td>{person.source}</td></tr>) : <tr><td colSpan="5" className="crm-empty">No matching contacts. Try another search.</td></tr>}</tbody></table></div>; }
function TaskRow({ task, onToggle }) { return <div className={`crm-task-row ${task.done ? 'is-done' : ''}`}><button type="button" className={`crm-task-check ${task.done ? 'checked' : ''}`} onClick={() => onToggle(task.id)} aria-label={task.done ? 'Mark task incomplete' : 'Mark task complete'}>{task.done && <Check size={13} />}</button><div className="crm-task-info"><strong>{task.title}</strong><span>{task.related}</span></div><span className="crm-task-date"><CalendarDays size={14} />{task.date}</span><span className={`crm-priority priority-${task.priority.toLowerCase()}`}><i />{task.priority}</span></div>; }

function ClientForm({ client, onClose, onSubmit }) {
  return <div className="crm-modal-backdrop" role="presentation"><section className="crm-modal" role="dialog" aria-modal="true" aria-labelledby="client-account-title"><div className="crm-modal-heading"><div><div className="crm-eyebrow">CLIENT ACCESS</div><h2 id="client-account-title">{client ? `Edit ${client.clientId}` : 'Create client account'}</h2><p>{client ? 'Update the client profile or set a new password.' : 'A client ID is assigned automatically.'}</p></div><button className="crm-icon-button" type="button" onClick={onClose} aria-label="Close"><X size={18} /></button></div><form className="crm-contact-form" onSubmit={onSubmit}><label>Contact name<input name="name" required minLength="2" defaultValue={client?.name || ''} placeholder="Client contact name" /></label><label>Company<input name="company" required defaultValue={client?.company || ''} placeholder="Company name" /></label><label>Email address<input name="email" type="email" required defaultValue={client?.email || ''} placeholder="client@company.com" /></label><label>Phone number<input name="phone" type="tel" defaultValue={client?.phone || ''} placeholder="+91 …" /></label><label>Service or project<input name="service" defaultValue={client?.service || ''} placeholder="Project or service" /></label><label>{client ? 'Change password (optional)' : 'Initial password'}<PasswordInput name="password" required={!client} minLength="12" autoComplete="new-password" placeholder={client ? 'Leave blank to keep current password' : 'At least 12 characters'} className="crm-password-input" /></label><label className="crm-form-wide">Account notes<textarea name="notes" rows="3" defaultValue={client?.notes || ''} placeholder="Optional notes for your team" /></label><div className="crm-form-actions"><button type="button" className="crm-secondary-button" onClick={onClose}>Cancel</button><button type="submit" className="crm-primary-button"><Building2 size={15} /> {client ? 'Save client' : 'Create client'}</button></div></form></section></div>;
}

function ProfileAvatar({ settings, fallback, large = false }) {
  const letter = settings?.displayName?.trim()?.slice(0, 1).toUpperCase() || fallback?.slice(0, 1).toUpperCase() || 'A';
  const avatarUrl = typeof settings?.avatar === 'string' ? settings.avatar : settings?.avatar?.secureUrl;
  return avatarUrl
    ? <Image className={`crm-avatar-image ${large ? 'large' : ''}`} src={avatarUrl} alt="Profile" width={large ? 64 : 32} height={large ? 64 : 32} unoptimized />
    : <span className={`crm-avatar crm-avatar-orange ${large ? 'large' : ''}`}>{letter}</span>;
}

function EmployeeForm({ onClose, onSubmit, employee = null }) {
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [allowances, setAllowances] = useState(() => (employee?.allowances || []).map((item) => ({ ...item })));
  const [deductions, setDeductions] = useState(() => (employee?.deductions || []).map((item) => ({ ...item })));
  const [qualifications, setQualifications] = useState(() => employee?.qualifications?.length
    ? employee.qualifications.map((item, index) => ({ ...item, id: index + 1 }))
    : [{ id: 1 }]);
  const addComponent = (setter) => setter((items) => [...items, { label: '', amount: '' }]);
  const sectionHeading = (Icon, title) => <div className="crm-employee-section-heading"><span><Icon size={19} /></span><h3>{title}</h3></div>;
  const uploadQualification = async (id, file) => {
    if (!file) return;
    setQualifications((items) => items.map((item) => item.id === id ? { ...item, uploading: true, uploadError: '' } : item));
    const body = new FormData();
    body.append('file', file);
    try {
      const { asset } = await apiRequest('/uploads/employee-document', { method: 'POST', body });
      setQualifications((items) => items.map((item) => item.id === id ? {
        ...item,
        uploading: false,
        uploadError: '',
        documentName: asset.originalName,
        documentPublicId: asset.publicId,
        documentFormat: asset.format,
        documentResourceType: asset.resourceType,
      } : item));
    } catch (error) {
      setQualifications((items) => items.map((item) => item.id === id ? { ...item, uploading: false, uploadError: error.message || 'Upload failed. Choose the file again to retry.' } : item));
    }
  };
  const handleSubmit = async (event) => {
    if (qualifications.some((item) => item.uploading)) {
      event.preventDefault();
      setSubmitError('Wait for qualification uploads to finish before saving.');
      return;
    }
    if (qualifications.some((item) => item.uploadError)) {
      event.preventDefault();
      setSubmitError('Retry or remove failed qualification uploads before saving.');
      return;
    }
    setSubmitting(true);
    setSubmitError('');
    try {
      const message = await onSubmit(event);
      if (message) setSubmitError(message);
    } finally {
      setSubmitting(false);
    }
  };

  const renderComponents = (title, items, setter, labelName, tone) => (
    <section className={`crm-pay-components ${tone}`}>
      <div className="crm-pay-components-heading"><h4>{title}</h4><button type="button" onClick={() => addComponent(setter)}><Plus size={15} /> Add New</button></div>
      <div className="crm-pay-table">
        <div className="crm-pay-table-head"><span>Component Label</span><span>Amount (₹)</span><span aria-hidden="true" /></div>
        {items.length === 0
          ? <div className="crm-pay-empty">No custom {tone === 'allowance' ? 'allowances' : 'deductions'} set</div>
          : items.map((item, index) => <div className="crm-pay-row" key={`${labelName}-${index}`}>
            <input aria-label={`${title} component label ${index + 1}`} name={labelName} required value={item.label} onChange={(event) => setter((current) => current.map((entry, row) => row === index ? { ...entry, label: event.target.value } : entry))} placeholder="e.g. HRA" />
            <input aria-label={`${title} amount ${index + 1}`} name={labelName === 'allowanceLabel' ? 'allowanceAmount' : 'deductionAmount'} type="number" min="0" step="0.01" required value={item.amount} onChange={(event) => setter((current) => current.map((entry, row) => row === index ? { ...entry, amount: event.target.value } : entry))} placeholder="0" />
            <button type="button" onClick={() => setter((current) => current.filter((_, row) => row !== index))} aria-label={`Remove ${title} row ${index + 1}`}><X size={15} /></button>
          </div>)}
      </div>
    </section>
  );

  return <div className="crm-modal-backdrop" role="presentation">
    <section className="crm-modal crm-employee-modal" role="dialog" aria-modal="true" aria-labelledby="add-employee-title">
      <div className="crm-modal-heading"><div><div className="crm-eyebrow">TEAM & ACCESS</div><h2 id="add-employee-title">{employee ? 'Edit employee details' : 'Create employee profile'}</h2><p>{employee ? `Update ${employee.employeeId}'s profile and pay details.` : 'An internal employee ID will be assigned automatically.'}</p></div><button className="crm-icon-button" type="button" onClick={onClose} aria-label="Close"><X size={18} /></button></div>
      <form className="crm-contact-form crm-employee-form" onSubmit={handleSubmit}>
        {submitError && <div className="crm-employee-notice" role="alert">{submitError}</div>}
        <div className="crm-form-section-label">PERSONAL DETAILS</div>
        <div className="crm-form-grid"><label>Full legal name<input name="name" required autoFocus defaultValue={employee?.name || ''} placeholder="As shown on official records" /></label><label>Work email<input name="email" required type="email" defaultValue={employee?.email || ''} placeholder="name@company.in" /></label><label>Phone number<input name="phone" required type="tel" defaultValue={employee?.phone || ''} placeholder="+91 …" /></label><label>Date of birth<input name="dob" type="date" defaultValue={employee?.dob || ''} /></label><label>Gender <select name="gender" defaultValue={employee?.gender || 'Prefer not to say'}><option>Prefer not to say</option><option>Female</option><option>Male</option><option>Non-binary</option></select></label><label className="crm-form-wide">Current address<textarea name="address" rows="2" defaultValue={employee?.address || ''} placeholder="Street, city, state, PIN code" /></label></div>
        <div className="crm-form-section-label">EMPLOYMENT DETAILS</div>
        <div className="crm-form-grid"><label>Department<input name="department" required defaultValue={employee?.department || ''} placeholder="e.g. Engineering" /></label><label>Designation<input name="designation" required defaultValue={employee?.designation || ''} placeholder="e.g. Frontend Developer" /></label><label>Joining date<input name="joiningDate" required type="date" defaultValue={employee?.joiningDate || ''} /></label><label>Employment type<select name="employmentType" defaultValue={employee?.employmentType || 'Full-time'}><option>Full-time</option><option>Part-time</option><option>Contract</option><option>Intern</option></select></label></div>
        <div className="crm-form-section-label">SALARY & PAY COMPONENTS</div>
        <div className="crm-form-grid crm-pay-grid"><label>Monthly basic salary (₹) *<span className="crm-pay-input"><span>₹</span><input name="basicSalary" type="number" min="0" step="0.01" defaultValue={employee?.basicSalary ?? employee?.salary ?? 0} required /></span></label><label>Provident fund (PF) rate (%)<span className="crm-pay-input"><span>%</span><input name="pfRate" type="number" min="0" max="100" step="0.01" defaultValue={employee?.pfRate ?? 12} /></span></label><label>ESI rate (%)<span className="crm-pay-input"><span>%</span><input name="esiRate" type="number" min="0" max="100" step="0.01" defaultValue={employee?.esiRate ?? 0.75} /></span></label></div>
        <div className="crm-pay-components-grid">{renderComponents('Monthly allowances (HRA, DA, etc.)', allowances, setAllowances, 'allowanceLabel', 'allowance')}{renderComponents('Fixed monthly deductions', deductions, setDeductions, 'deductionLabel', 'deduction')}</div>
        {sectionHeading(Users, 'RELIGION & CATEGORY')}
        <div className="crm-form-grid crm-form-grid-four"><label>Nationality<select name="nationality" defaultValue={employee?.nationality || 'INDIAN'}><option>INDIAN</option><option>Other</option></select></label><label>Religion<select name="religion" defaultValue={employee?.religion || ''}><option value="">Select</option><option>Hindu</option><option>Muslim</option><option>Christian</option><option>Sikh</option><option>Buddhist</option><option>Jain</option><option>Other</option><option>Prefer not to say</option></select></label><label>Category<select name="category" defaultValue={employee?.category || ''}><option value="">Select</option><option>General</option><option>OBC</option><option>SC</option><option>ST</option><option>EWS</option><option>Other</option><option>Prefer not to say</option></select></label><label>Marital status<select name="maritalStatus" defaultValue={employee?.maritalStatus || ''}><option value="">Select</option><option>Single</option><option>Married</option><option>Divorced</option><option>Widowed</option><option>Other</option><option>Prefer not to say</option></select></label></div>
        {sectionHeading(Landmark, 'BANK ACCOUNT DETAILS')}
        <div className="crm-form-grid crm-form-grid-four crm-bank-grid"><label>Account holder name<input name="bankAccountHolder" defaultValue={employee?.bankAccountHolder || ''} autoComplete="off" /></label><label>Bank name<input name="bankName" defaultValue={employee?.bankName || ''} autoComplete="off" /></label><label>IFSC code<input name="ifscCode" defaultValue={employee?.ifscCode || ''} maxLength={11} pattern="[A-Za-z]{4}0[A-Za-z0-9]{6}" title="Enter a valid 11-character IFSC code." autoComplete="off" /></label><label>Account no.<input name="bankAccountNumber" defaultValue={employee?.bankAccountNumber || ''} maxLength={34} inputMode="numeric" autoComplete="off" /></label><label>PAN no.<input name="panNumber" defaultValue={employee?.panNumber || ''} maxLength={10} pattern="[A-Za-z]{5}[0-9]{4}[A-Za-z]" title="Enter a valid 10-character PAN." autoComplete="off" /></label><label>PF account number<input name="pfAccountNumber" defaultValue={employee?.pfAccountNumber || ''} maxLength={30} autoComplete="off" /></label><label>Universal account number (UAN)<input name="uan" defaultValue={employee?.uan || ''} maxLength={12} inputMode="numeric" pattern="[0-9]{12}" title="UAN must contain 12 digits." autoComplete="off" /></label></div>
        {sectionHeading(GraduationCap, 'QUALIFICATION')}
        <div className="crm-qualification-table">
          <div className="crm-qualification-head"><span>Qualification</span><span>College/University</span><span>Passing year</span><span>Document</span><span /></div>
          {qualifications.map((row, index) => <div className="crm-qualification-row" key={row.id}>
            <input name="qualificationName" aria-label={`Qualification ${index + 1}`} defaultValue={row.qualification || ''} placeholder="e.g. Bachelor of Technology" />
            <input name="qualificationInstitution" aria-label={`College or university ${index + 1}`} defaultValue={row.institution || ''} placeholder="College/University" />
            <select name="qualificationYear" aria-label={`Passing year ${index + 1}`} defaultValue={row.passingYear || ''}><option value="">Select</option>{Array.from({ length: 61 }, (_, year) => new Date().getFullYear() - year).map((year) => <option key={year} value={year}>{year}</option>)}</select>
            <div className="crm-qualification-document"><input type="hidden" name="qualificationExistingDocument" value={row.documentName || ''} readOnly /><input type="hidden" name="qualificationDocumentName" value={row.documentName || ''} readOnly /><input type="hidden" name="qualificationDocumentPublicId" value={row.documentPublicId || ''} readOnly /><input type="hidden" name="qualificationDocumentFormat" value={row.documentFormat || ''} readOnly /><input type="hidden" name="qualificationDocumentResourceType" value={row.documentResourceType || ''} readOnly /><input className="crm-qualification-file" aria-label={`Qualification document ${index + 1}`} type="file" accept="application/pdf,image/jpeg,image/png,image/webp,image/gif,image/avif" onChange={(event) => uploadQualification(row.id, event.target.files?.[0])} />{row.uploading && <small className="crm-qualification-existing">Uploading securely to Cloudinary…</small>}{row.uploadError && <small className="crm-qualification-existing" role="alert">{row.uploadError}</small>}{row.documentName && !row.uploading && !row.uploadError && <small className="crm-qualification-existing">Saved to Cloudinary: {row.documentName}</small>}</div>
            <button className="crm-qualification-remove" type="button" onClick={() => setQualifications((items) => items.filter((item) => item.id !== row.id))} aria-label={`Remove qualification ${index + 1}`}><X size={15} /></button>
          </div>)}
          <button className="crm-qualification-add" type="button" onClick={() => setQualifications((items) => [...items, { id: Date.now() + items.length }])} aria-label="Add another qualification"><Plus size={21} /></button>
          <p className="crm-qualification-help">PDF and image documents are uploaded privately to Cloudinary when selected.</p>
        </div>
        <div className="crm-form-section-label">EMERGENCY CONTACT</div><div className="crm-form-grid"><label>Contact name<input name="emergencyName" defaultValue={employee?.emergencyName || ''} placeholder="Optional" /></label><label>Contact phone<input name="emergencyPhone" type="tel" defaultValue={employee?.emergencyPhone || ''} placeholder="Optional" /></label></div>
        <div className="crm-form-section-label">ACCOUNT ACCESS</div><div className="crm-form-grid"><label className="crm-form-wide">{employee ? 'Change password (optional)' : 'Initial password'}<PasswordInput name="password" required={!employee} minLength="12" autoComplete="new-password" placeholder={employee ? 'Leave blank to keep the current password' : 'At least 12 characters'} className="crm-password-input" /><small className="crm-field-help">{employee ? 'Passwords are securely hashed by the server.' : 'The employee will sign in with their employee ID and this password.'}</small></label></div>
        <div className="crm-form-actions"><button type="button" className="crm-secondary-button" onClick={onClose} disabled={submitting}>Cancel</button><button className="crm-primary-button" type="submit" disabled={submitting}><UserRoundPlus size={15} /> {submitting ? 'Saving…' : employee ? 'Save details' : 'Create employee'}</button></div>
      </form>
    </section>
  </div>;
}

function ClientPortal({ session, onLogout }) {
  const [section, setSection] = useState('overview');
  const [mobileNav, setMobileNav] = useState(false);
  const [account, setAccount] = useState(() => ({ ...(session.clientProfile || {}), name: session.name, email: session.email, clientId: session.clientId, profileImage: session.profileImage }));
  const [notice, setNotice] = useState('');
  const [noticeType, setNoticeType] = useState('success');
  const [saving, setSaving] = useState(false);
  const profileFields = [
    ['Client ID', account.clientId],
    ['Contact name', account.name],
    ['Account email', account.email],
    ['Company', account.company],
    ['Phone number', account.phone],
    ['Service or project', account.service],
    ['Account status', 'Active'],
  ];
  const displayValue = (value) => value !== undefined && value !== null && String(value).trim() ? String(value) : 'Not provided';
  const saveSettings = async (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setSaving(true); setNotice('');
    try {
      const { client } = await apiRequest('/clients/me', {
        method: 'PATCH',
        body: JSON.stringify({
          name: String(form.get('name') || '').trim(),
          company: String(form.get('company') || '').trim(),
          phone: String(form.get('phone') || '').trim(),
        }),
      });
      setAccount((current) => ({ ...current, ...client }));
      setNoticeType('success'); setNotice('Your account settings have been saved.');
    } catch (error) {
      setNoticeType('error'); setNotice(error.message || 'Could not save your account settings.');
    } finally { setSaving(false); }
  };
  const uploadPhoto = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) { setNoticeType('error'); setNotice('Choose an image file for your profile photo.'); event.target.value = ''; return; }
    if (file.size > 8 * 1024 * 1024) { setNoticeType('error'); setNotice('Choose an image smaller than 8 MB.'); event.target.value = ''; return; }
    try {
      const body = new FormData(); body.append('file', file);
      const { asset } = await apiRequest('/uploads/profile-image', { method: 'POST', body });
      setAccount((current) => ({ ...current, profileImage: asset }));
      setNoticeType('success'); setNotice('Your Profile photo saved now');
    } catch (error) { setNoticeType('error'); setNotice(error.message || 'Could not upload that image. Try again.'); }
    event.target.value = '';
  };
  const removePhoto = async () => {
    try {
      await apiRequest('/uploads/profile-image', { method: 'DELETE' });
      setAccount((current) => ({ ...current, profileImage: null }));
      setNoticeType('success'); setNotice('Profile photo removed from Cloudinary and your account.');
    } catch (error) { setNoticeType('error'); setNotice(error.message || 'Could not remove your profile photo.'); }
  };

  return <div className="crm-shell">
    <aside className={`crm-sidebar ${mobileNav ? 'crm-sidebar-open' : ''}`}>
      <div className="crm-brand"><Logo href="/" showText={false} size={48} className="crm-brand-logo" /><span className="crm-brand-copy"><strong>Beltus</strong><span className="crm-brand-sub">Client workspace</span></span></div>
      <div className="crm-workspace-label">WORKSPACE</div>
      <nav className="crm-nav" aria-label="Client portal sections">
        {[{ id: 'overview', label: 'Overview', icon: LayoutDashboard }, { id: 'services', label: 'Services', icon: BriefcaseBusiness }, { id: 'settings', label: 'Settings', icon: Settings }].map(({ id, label, icon: Icon }) => <button key={id} type="button" className={`crm-nav-item ${section === id ? 'active' : ''}`} onClick={() => { setSection(id); setMobileNav(false); }}><Icon size={17} />{label}</button>)}
      </nav>
      <div className="crm-sidebar-bottom"><div className="crm-help-card"><div className="crm-help-icon"><Building2 size={16} /></div><strong>Need help with your account?</strong><p>Contact your Beltus account manager for support with your project.</p></div><div className="crm-user"><ProfileAvatar settings={{ displayName: account.name, avatar: account.profileImage }} fallback={account.email} /><span className="crm-user-detail"><strong>{account.name}</strong><small>{account.email}</small></span><button className="crm-icon-button crm-logout" type="button" onClick={onLogout} aria-label="Log out"><LogOut size={16} /></button></div></div>
    </aside>
    <main className="crm-main">
      <header className="crm-topbar"><button className="crm-icon-button crm-menu-button" type="button" onClick={() => setMobileNav((open) => !open)} aria-label="Open navigation"><Menu size={19} /></button><div className="crm-breadcrumb">Client workspace <span>/</span> <strong>{({ overview: 'Overview', services: 'Services', settings: 'Settings' })[section]}</strong></div><div className="crm-top-actions"><button type="button" className="crm-top-avatar" aria-label="Open profile settings" onClick={() => setSection('settings')}><ProfileAvatar settings={{ displayName: account.name, avatar: account.profileImage }} fallback={account.email} /></button><button className="crm-secondary-button" type="button" onClick={onLogout}><LogOut size={15} /> Log out</button></div></header>
      <div className="crm-content">
        {notice && <div className={`crm-employee-notice ${noticeType === 'error' ? 'crm-blog-error' : ''}`} role={noticeType === 'error' ? 'alert' : 'status'}>{notice}<button type="button" onClick={() => setNotice('')} aria-label="Dismiss notice"><X size={14} /></button></div>}
        {section === 'overview' ? <>
          <div className="crm-page-heading"><div><div className="crm-eyebrow">CLIENT WORKSPACE · {account.clientId}</div><h1>Welcome, {account.name.split(/\s+/)[0]}</h1><p>Your account and project details, as saved by your Beltus team.</p></div><span className="crm-contact-status customer"><i />Active account</span></div>
          <section className="crm-panel crm-settings-panel"><div className="crm-settings-title"><div><h2>Account overview</h2><p>These details are linked to your Client Portal login.</p></div></div><div className="crm-profile-grid">{profileFields.map(([label, value]) => <div className="crm-profile-field" key={label}><span>{label}</span><strong>{displayValue(value)}</strong></div>)}</div></section>
          <section className="crm-panel crm-settings-panel"><div className="crm-settings-title"><div><h2>Account notes</h2><p>Information added by your Beltus account manager.</p></div></div><p className="crm-private-note">{displayValue(account.notes)}</p><p className="crm-private-note">For changes to service or account notes, contact your Beltus account manager.</p></section>
        </> : section === 'services' ? <ClientServices /> : <>
          <div className="crm-page-heading"><div><div className="crm-eyebrow">MAKE YOUR WORKSPACE YOURS</div><h1>Profile settings</h1><p>Update the contact details linked to your client account.</p></div></div>
          <section className="crm-panel crm-settings-panel"><div className="crm-settings-title"><div><h2>Your profile</h2><p>Your changes are saved to your client account in MongoDB.</p></div></div>
            <div className="crm-photo-editor"><ProfileAvatar settings={{ displayName: account.name, avatar: account.profileImage }} fallback={account.email} large /><div><strong>Profile photo</strong><p>Choose a photo to personalize your workspace.</p><label className="crm-secondary-button crm-upload-button">Upload photo<input type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/avif" onChange={uploadPhoto} /></label>{account.profileImage && <button className="crm-remove-photo" type="button" onClick={removePhoto}>Remove photo</button>}</div></div>
            <form className="crm-settings-form" onSubmit={saveSettings}><label>Contact name<input name="name" required minLength="2" maxLength="160" value={account.name} onChange={(event) => setAccount((current) => ({ ...current, name: event.target.value }))} /></label><label>Company<input name="company" required maxLength="160" value={account.company || ''} onChange={(event) => setAccount((current) => ({ ...current, company: event.target.value }))} /></label><label>Account email<input value={account.email} readOnly /><small>Contact your account manager if your sign-in email needs to change.</small></label><label>Phone number<input name="phone" type="tel" maxLength="40" value={account.phone || ''} onChange={(event) => setAccount((current) => ({ ...current, phone: event.target.value }))} /></label><div className="crm-form-actions"><button className="crm-primary-button" type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save profile'}</button></div></form>
          </section>
        </>}
      </div>
    </main>
    {mobileNav && <button className="crm-mobile-scrim" aria-label="Close navigation" onClick={() => setMobileNav(false)} />}
  </div>;
}

function ClientServices() {
  const [quotes, setQuotes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [expandedQuote, setExpandedQuote] = useState(null);
  const [activePdf, setActivePdf] = useState('');
  const [activeDecision, setActiveDecision] = useState('');
  const [notice, setNotice] = useState('');
  const quoteRefreshInFlight = useRef(false);

  const loadQuotes = useCallback(async ({ silent = false } = {}) => {
    if (quoteRefreshInFlight.current) return;
    quoteRefreshInFlight.current = true;
    if (!silent) { setLoading(true); setError(''); }
    try {
      const result = await apiRequest('/quotes/portal', { cache: 'no-store' });
      setQuotes(result.quotes || []);
    } catch (loadError) { if (!silent) setError(loadError.message || 'Could not load services and quotes.'); }
    finally {
      quoteRefreshInFlight.current = false;
      if (!silent) setLoading(false);
    }
  }, []);
  useEffect(() => {
    void loadQuotes();
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') void loadQuotes({ silent: true });
    }, 5000);
    return () => window.clearInterval(interval);
  }, [loadQuotes]);

  const decideQuote = async (quote, decision) => {
    const verb = decision === 'Accepted' ? 'accept' : 'reject';
    if (decision === 'Declined' && !window.confirm('Reject this quote? This decision cannot be changed later.')) return;
    setActiveDecision(quote._id); setError(''); setNotice('');
    try {
      const result = await apiRequest(`/quotes/portal/${encodeURIComponent(quote._id)}/decision`, { method: 'POST', body: { decision } });
      setQuotes((current) => current.map((item) => item._id === quote._id ? result.quote : item));
      setNotice(decision === 'Accepted' ? `Quote accepted. Invoice ${result.invoice?.invoiceNumber || result.quote.invoiceNumber} is ready.` : 'Quote rejected.');
    } catch (decisionError) { setError(decisionError.message || `Could not ${verb} this quote.`); }
    finally { setActiveDecision(''); }
  };

  const openPdf = async (quote, download = false) => {
    const preview = download ? null : window.open('about:blank', '_blank');
    if (!download && !preview) { setError('Allow pop-ups to open the quote PDF.'); return; }
    setActivePdf(quote._id); setError('');
    try {
      const apiBase = (process.env.NEXT_PUBLIC_CRM_API_URL || '/api/v1').replace(/\/$/, '');
      const endpoint = `${apiBase}/quotes/portal/${encodeURIComponent(quote._id)}/pdf?download=${download ? 'true' : 'false'}`;
      const response = await fetch(endpoint, { credentials: 'include', cache: 'no-store' });
      if (!response.ok) {
        const payload = await response.json().catch(() => ({}));
        throw new Error(payload?.error?.message || 'Could not open this quote PDF.');
      }
      const objectUrl = URL.createObjectURL(await response.blob());
      if (download) {
        const link = document.createElement('a');
        link.href = objectUrl;
        link.download = `Beltus-${quote.invoiceNumber || quote.quoteNumber}.pdf`;
        document.body.appendChild(link); link.click(); link.remove();
      } else preview.location.href = objectUrl;
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
    } catch (pdfError) {
      preview?.close();
      setError(pdfError.message || 'Could not open this quote PDF.');
    } finally { setActivePdf(''); }
  };

  const purchases = quotes.filter((quote) => quote.status === 'Accepted').flatMap((quote) => (quote.items || []).map((item) => ({ quote, item })));
  const formatMoney = (amount) => money(Number(amount) || 0);
  const formatDate = (value) => value ? new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(value)) : '—';

  return <>
    <div className="crm-page-heading"><div><div className="crm-eyebrow">YOUR BELTUS ACCOUNT</div><h1>Services</h1><p>View your accepted packages and the quotes shared with your account.</p></div></div>
    {error && <div className="crm-package-error" role="alert">{error}<button type="button" onClick={() => void loadQuotes()}>Retry</button></div>}
    {notice && <div className="crm-package-success" role="status">{notice}</div>}
    <section className="crm-panel crm-client-services-panel">
      <div className="crm-client-services-heading"><span className="crm-package-icon"><BriefcaseBusiness size={18} /></span><div><h2>Packages & services</h2><p>Accepted quotes appear here as purchased services.</p></div></div>
      {loading ? <div className="crm-quote-empty">Loading your services…</div> : purchases.length ? <div className="crm-client-purchases">{purchases.map(({ quote, item }, index) => <article className="crm-client-purchase" key={`${quote._id}-${item._id || index}`}><span className="crm-client-purchase-icon"><FileText size={17} /></span><div className="crm-client-purchase-main"><strong>{item.packageName || item.title}</strong><small>{item.packageName ? 'Package' : 'Service'} · {quote.quoteNumber} · {quote.status === 'Accepted' ? `Invoice ${quote.invoiceNumber || quote.quoteNumber} · Purchased ${formatDate(quote.acceptedAt || quote.updatedAt)}` : `Quote sent ${formatDate(quote.emailSentAt || quote.updatedAt)}`} · Sent by {quote.sentByRole === 'Admin' ? 'Admin' : quote.sentByName || quote.createdByName || 'Beltus'}</small></div><strong className="crm-client-purchase-price">{formatMoney(item.amount)}</strong></article>)}</div> : <div className="crm-client-services-empty"><strong>No packages or services yet</strong><p>Accepted quotes appear here as purchased packages and services.</p></div>}
    </section>

    <section className="crm-panel crm-client-quotes-panel">
      <div className="crm-client-services-heading"><span className="crm-package-icon"><FileText size={18} /></span><div><h2>Quotes & invoices</h2><p>Accept or reject quotes, then view or download your invoice PDF.</p></div><span className="crm-count-pill">{quotes.length}</span></div>
      {loading ? null : quotes.length ? <div className="crm-client-quotes-list">{quotes.map((quote) => <article className="crm-client-quote-card" key={quote._id}>
        <div className="crm-client-quote-top"><div><strong>{quote.title}</strong><small>{quote.invoiceNumber || quote.quoteNumber} · Created {formatDate(quote.createdDate)} · Valid until {formatDate(quote.validUntil)} · Sent by {quote.sentByRole === 'Admin' ? 'Admin' : quote.sentByName || quote.createdByName || 'Beltus'}</small></div><span className={`crm-contact-status ${quote.status === 'Accepted' ? 'customer' : quote.status === 'Sent' ? 'lead' : 'inactive'}`}><i />{quote.status}</span></div>
        <div className="crm-client-quote-summary"><span>{quote.items?.length || 0} line items</span><strong>{formatMoney(quote.total)}</strong></div>
        <div className="crm-client-quote-actions">{quote.status === 'Sent' && <><button className="crm-primary-button" type="button" disabled={activeDecision === quote._id} onClick={() => void decideQuote(quote, 'Accepted')}><Check size={14} />{activeDecision === quote._id ? 'Saving…' : 'Accept quote'}</button><button className="crm-secondary-button crm-client-reject-button" type="button" disabled={activeDecision === quote._id} onClick={() => void decideQuote(quote, 'Declined')}><X size={14} />Reject</button></>}<button className="crm-secondary-button" type="button" onClick={() => setExpandedQuote((current) => current === quote._id ? null : quote._id)}><Eye size={14} />{expandedQuote === quote._id ? 'Hide details' : 'View details'}</button><button className="crm-secondary-button" type="button" disabled={activePdf === quote._id} onClick={() => void openPdf(quote)}><Eye size={14} />{quote.status === 'Accepted' ? 'View invoice' : 'View PDF'}</button><button className="crm-primary-button" type="button" disabled={activePdf === quote._id} onClick={() => void openPdf(quote, true)}><Download size={14} />{activePdf === quote._id ? 'Preparing…' : quote.status === 'Accepted' ? 'Download invoice PDF' : 'Download quote PDF'}</button></div>
        {expandedQuote === quote._id && <div className="crm-client-quote-details"><p>{quote.description || 'No additional description.'}</p><div className="crm-table-wrap"><table className="crm-table"><thead><tr><th>ITEM</th><th>QTY</th><th>RATE</th><th>AMOUNT</th></tr></thead><tbody>{quote.items?.map((item, index) => <tr key={item._id || index}><td><strong>{item.packageName || item.title}</strong>{item.description && <small>{item.description}</small>}</td><td>{item.quantity}</td><td>{formatMoney(item.rate)}</td><td>{formatMoney(item.amount)}</td></tr>)}</tbody></table></div><div className="crm-client-quote-totals"><span>Subtotal <strong>{formatMoney(quote.subtotal)}</strong></span><span>Discount <strong>− {formatMoney(quote.discountTotal)}</strong></span><span>Tax ({quote.taxRate}%) <strong>{formatMoney(quote.taxTotal)}</strong></span><span className="total">Total due <strong>{formatMoney(quote.total)}</strong></span></div>{quote.terms && <div className="crm-client-quote-terms"><strong>Payment terms & conditions</strong><p>{quote.terms}</p></div>}</div>}
      </article>)}</div> : <div className="crm-client-services-empty"><strong>No quotes have been shared yet</strong><p>Quotes sent to your registered client account will appear here.</p></div>}
    </section>
  </>;
}

function EmployeeOverview({ employee, session, onOpenSettings }) {
  const qualifications = employee.qualifications || [];
  const displayValue = (value) => value !== undefined && value !== null && String(value).trim() ? String(value) : 'Not provided';
  const componentSummary = (items) => items?.length ? items.map((item) => `${item.label}: ${money(Number(item.amount) || 0)}`).join(', ') : 'None';
  const profileSections = [
    ['Personal details', 'Your personal and contact information', [
      ['Full legal name', session.name], ['Work email', session.email], ['Phone number', employee.phone],
      ['Date of birth', employee.dob], ['Gender', employee.gender], ['Current address', employee.address],
      ['Nationality', employee.nationality], ['Religion', employee.religion], ['Category', employee.category], ['Marital status', employee.maritalStatus],
    ]],
    ['Employment details', 'Your role and work information', [
      ['Employee ID', session.employeeId], ['Department', employee.department], ['Designation', employee.designation],
      ['Joining date', employee.joiningDate], ['Employment type', employee.employmentType],
    ]],
    ['Compensation', 'Pay details saved on your employee record', [
      ['Monthly basic salary', employee.basicSalary !== undefined ? money(Number(employee.basicSalary) || 0) : 'Not provided'],
      ['PF rate', employee.pfRate !== undefined ? `${employee.pfRate}%` : 'Not provided'],
      ['ESI rate', employee.esiRate !== undefined ? `${employee.esiRate}%` : 'Not provided'],
      ['Allowances', componentSummary(employee.allowances)], ['Deductions', componentSummary(employee.deductions)],
    ]],
    ['Bank & statutory details', 'Your banking and statutory information', [
      ['Account holder name', employee.bankAccountHolder], ['Bank name', employee.bankName], ['IFSC code', employee.ifscCode],
      ['Account number', employee.bankAccountNumber], ['PAN number', employee.panNumber],
      ['PF account number', employee.pfAccountNumber], ['UAN', employee.uan],
    ]],
    ['Emergency contact', 'Person to contact in an emergency', [
      ['Contact name', employee.emergencyName], ['Contact phone', employee.emergencyPhone],
    ]],
  ];
  const renderProfileSection = ([title, caption, rows]) => <section className="crm-panel crm-pipeline-panel" key={title}><PanelHeading title={title} caption={caption} /><div className="crm-profile-grid">{rows.map(([label, value]) => <div className="crm-profile-field" key={label}><span>{label}</span><strong>{displayValue(value)}</strong></div>)}</div></section>;
  return <>
    <div className="crm-page-heading"><div><div className="crm-eyebrow">EMPLOYEE WORKSPACE · {session.employeeId}</div><h1>Welcome, {session.name.split(/\s+/)[0]}</h1><p>Your personal employee overview and account details.</p></div><button className="crm-primary-button" onClick={onOpenSettings} type="button"><Settings size={16} /> Profile settings</button></div>
    <div className="crm-stats-grid crm-employee-stats-grid">
      <StatCard title="Employee ID" value={session.employeeId} hint="Your sign-in ID" icon={UserRoundPlus} tone="peach" trend="Use your email or employee ID to sign in" />
      <StatCard title="Department" value={employee.department || 'Not assigned'} hint="Your team" icon={Building2} tone="lavender" trend="Your department" />
      <StatCard title="Designation" value={employee.designation || 'Not assigned'} hint="Your role" icon={BriefcaseBusiness} tone="peach" trend="Your designation" />
      <StatCard title="Start date" value={employee.joiningDate || '—'} hint="Joining date" icon={CalendarDays} tone="mint" trend={employee.employmentType || 'Employment type not set'} />
      <StatCard title="Monthly basic pay" value={employee.basicSalary !== undefined ? money(Number(employee.basicSalary) || 0) : '—'} hint="From your employee record" icon={CircleDollarSign} tone="sky" trend="Contact your admin about payroll details" />
    </div>
    <div className="crm-overview-grid">
      {profileSections.map(renderProfileSection)}
      <section className="crm-panel crm-tasks-panel"><PanelHeading title="Qualifications" caption="Education and uploaded documents" /><div className="crm-task-list">{qualifications.length ? qualifications.map((item, index) => <div className="crm-task-row" key={`${item.qualification}-${index}`}><div className="crm-task-info"><strong>{displayValue(item.qualification)}</strong><span>{[item.institution, item.passingYear].filter(Boolean).join(' · ') || 'Details not provided'}</span></div><span className="crm-task-date"><GraduationCap size={14} />{item.documentName || 'No document'}</span></div>) : <p className="crm-empty">No qualifications have been added to your profile yet.</p>}</div></section>
    </div>
  </>;
}

function EmployeeProfile({ employee, onClose, onRefresh, onResend }) {
  const [offerLetterBusy, setOfferLetterBusy] = useState(false);
  useEffect(() => {
    if (employee.offerLetterEmail?.status !== 'pending') return undefined;
    let active = true;
    const refresh = async () => { if (active) await onRefresh(employee.id); };
    const timer = setInterval(refresh, 4000);
    void refresh();
    return () => { active = false; clearInterval(timer); };
  }, [employee.id, employee.offerLetterEmail?.status, onRefresh]);
  const maskTail = (value) => value ? `•••• ${String(value).slice(-4)}` : 'Not provided';
  const maskPan = (value) => value ? `${String(value).slice(0, 2)}••••${String(value).slice(-3)}` : 'Not provided';
  const fields = [['Work email', employee.email], ['Phone', employee.phone], ['Date of birth', employee.dob || 'Not provided'], ['Gender', employee.gender], ['Department', employee.department], ['Designation', employee.designation], ['Joining date', employee.joiningDate], ['Employment type', employee.employmentType], ['Monthly basic salary', money(Number(employee.basicSalary ?? employee.salary) || 0)], ['PF rate', `${employee.pfRate ?? 0}%`], ['ESI rate', `${employee.esiRate ?? 0}%`], ['Monthly allowances', employee.allowances?.length ? employee.allowances.map((item) => `${item.label}: ${money(item.amount)}`).join(', ') : 'None'], ['Fixed monthly deductions', employee.deductions?.length ? employee.deductions.map((item) => `${item.label}: ${money(item.amount)}`).join(', ') : 'None'], ['Nationality', employee.nationality || 'Not provided'], ['Religion', employee.religion || 'Not provided'], ['Category', employee.category || 'Not provided'], ['Marital status', employee.maritalStatus || 'Not provided'], ['Account holder name', employee.bankAccountHolder || 'Not provided'], ['Bank name', employee.bankName || 'Not provided'], ['IFSC code', employee.ifscCode || 'Not provided'], ['Account no.', maskTail(employee.bankAccountNumber)], ['PAN no.', maskPan(employee.panNumber)], ['PF account number', maskTail(employee.pfAccountNumber)], ['UAN', maskTail(employee.uan)], ['Qualifications', employee.qualifications?.length ? employee.qualifications.map((item) => [item.qualification, item.institution, item.passingYear, item.documentName].filter(Boolean).join(' · ')).join('; ') : 'Not provided'], ['Address', employee.address || 'Not provided'], ['Emergency contact', employee.emergencyName || 'Not provided'], ['Emergency phone', employee.emergencyPhone || 'Not provided']];
  return <div className="crm-modal-backdrop" role="presentation"><section className="crm-modal crm-profile-modal" role="dialog" aria-modal="true" aria-labelledby="employee-profile-title"><div className="crm-modal-heading"><div><div className="crm-eyebrow">EMPLOYEE PROFILE · {employee.employeeId}</div><h2 id="employee-profile-title">{employee.name}</h2><p>{employee.designation} · {employee.department}</p></div><button className="crm-icon-button" type="button" onClick={onClose} aria-label="Close profile"><X size={18} /></button></div><div className="crm-profile-grid">{fields.map(([label, value]) => <div className="crm-profile-field" key={label}><span>{label}</span><strong>{value}</strong></div>)}</div><div className="crm-profile-access"><span>Offer letter email</span><strong className={`crm-contact-status ${employee.offerLetterEmail?.status === 'sent' ? 'customer' : employee.offerLetterEmail?.status === 'failed' ? 'inactive' : 'lead'}`}><i />{employee.offerLetterEmail?.status || 'not-sent'}</strong>{employee.offerLetterEmail?.sentAt && <small>Sent {new Date(employee.offerLetterEmail.sentAt).toLocaleString('en-IN')}</small>}{employee.offerLetterEmail?.lastError && <small role="status">{employee.offerLetterEmail.lastError}</small>}</div><p className="crm-private-note">Bank and statutory identifiers are masked in this view. Employee profiles and offer letter delivery status are stored in MongoDB.</p><div className="crm-profile-access"><span>Account email</span><strong>{employee.email}</strong><small>Password is securely hashed and cannot be viewed or recovered.</small></div><div className="crm-form-actions">{employee.offerLetterEmail?.status === 'pending' && <button type="button" className="crm-secondary-button" disabled={offerLetterBusy} onClick={async () => { setOfferLetterBusy(true); try { await onRefresh(employee.id); } finally { setOfferLetterBusy(false); } }}>{offerLetterBusy ? 'Refreshing…' : 'Refresh delivery status'}</button>}{employee.offerLetterEmail?.status === 'failed' && <button type="button" className="crm-primary-button" disabled={offerLetterBusy} onClick={async () => { setOfferLetterBusy(true); try { await onResend(employee); } finally { setOfferLetterBusy(false); } }}>{offerLetterBusy ? 'Queueing…' : 'Resend offer letter'}</button>}<button type="button" className="crm-secondary-button" onClick={onClose}>Close profile</button></div></section></div>;
}
