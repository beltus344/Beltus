'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Image from 'next/image';
import Logo from '@/components/ui/Logo';
import BeltusLoading from '@/components/ui/BeltusLoading';
import {
  Activity, ArrowUpRight, BriefcaseBusiness, Building2, CalendarDays, GraduationCap, Landmark,
  Cake, Check, ChevronDown, CircleDollarSign, ClipboardList, LayoutDashboard,
  ArrowDownToLine, Eye, FileText, LogOut, Mail, Menu, MoreHorizontal, Pencil, Plus, Search, Settings, Settings2, Trash2, Users, UserRoundPlus, UserX, WalletCards, X,
} from 'lucide-react';
import { connectLocalWorkspace, workspaceStorageKey } from '@/lib/local-workspace';
import { clearPortalSession, getPortalSession } from '@/lib/portalAuth';
import { apiRequest } from '@/lib/api/client';
import { hasInvoice, openQuotePdf } from '@/lib/api/quote-pdf';
import EmployeeBirthDateField from '@/components/portal/EmployeeBirthDateField';
import PasswordInput from '@/components/ui/PasswordInput';
import BlogManagement from '@/components/portal/BlogManagement';
import PackageCatalog from '@/components/portal/PackageCatalog';
import ClientForm, { clientFormPayload, clientInvitationNotice } from '@/components/portal/ClientForm';
import QuoteManagement from '@/components/portal/QuoteManagement';
import ProjectManagement from '@/components/portal/ProjectManagement';
import { PayrollWorkspace, MySalary } from '@/components/portal/EmployeePayments';
import { MyOfferLetter, OfferLetterFields, OfferLetterModal, readOfferLetter } from '@/components/portal/EmployeeOfferLetter';
import { updateOfferLetterField } from '@/lib/employee-offer.mjs';
import { compareEmployeeIds, employeeIdError, employeeSequence, formatEmployeeId } from '@/backend/src/config/employee-id.mjs';
import { employeeEmailSuggestion } from '@/backend/src/config/employee-email.mjs';
import EmployeeAttendance from '@/components/portal/EmployeeAttendance';
import AttendanceManagement from '@/components/portal/AttendanceManagement';
import VisitorAnalytics from '@/components/portal/VisitorAnalytics';

const apiBase = (process.env.NEXT_PUBLIC_CRM_API_URL || '/api/v1').replace(/\/$/, '');
const starterContactIds = new Set(['c1', 'c2', 'c3', 'c4', 'c5']);
const employeeDepartments = ['Information Technology', 'Sales and Marketing'];
const invitationInProgress = (status) => status === 'Pending' || status === 'Sending';
function employeeEmailNotice(status) {
  if (status === 'Sent') return 'The email provider accepted the sign-in details.';
  if (status === 'Failed') return 'Sign-in email failed. Check the work email and resend from Actions.';
  if (status === 'Needs review') return 'Sign-in email delivery is unconfirmed. Check the provider before resending.';
  return status === 'Sending' ? 'Sending sign-in details.' : 'Sign-in email pending.';
}
const employeeDesignations = [
  'Senior Software Developer',
  'Full Stack Web Developer',
  'UI/UX Developer',
  'Marketing',
  'Digital Marketing Executive',
  'Software Developer',
  'Senior Digital Marketing Executive',
  'Technical Team Lead',
  'Marketing Team Lead',
  'Marketing Manager',
  'Project Manager',
  'Human Resources',
];

const cleanTitle = (value) => String(value ?? '').trim().replace(/\s+/g, ' ');

function employmentOptions(names, current) {
  const options = new Map();
  for (const value of names) {
    const name = cleanTitle(value);
    if (name && !options.has(name.toLowerCase())) options.set(name.toLowerCase(), name);
  }
  if (current) options.set(current.toLowerCase(), current);
  return Array.from(options.values());
}

const sections = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'packages', label: 'Packages', icon: CircleDollarSign },
  { id: 'quotes', label: 'Quotes', icon: FileText },
  { id: 'contacts', label: 'Contacts', icon: Users },
  { id: 'employees', label: 'Employees', icon: UserRoundPlus },
  { id: 'payroll', label: 'Employee Payments', icon: WalletCards },
  { id: 'attendance-management', label: 'Attendance Management', icon: CalendarDays },
  { id: 'attendance', label: 'My Attendance', icon: CalendarDays },
  { id: 'my-salary', label: 'My Salary & Payslips', icon: WalletCards },
  { id: 'clients', label: 'Clients', icon: Building2 },
  { id: 'leads', label: 'Sales pipeline', icon: BriefcaseBusiness },
  { id: 'tasks', label: 'Tasks & follow-ups', icon: ClipboardList },
  { id: 'blog', label: 'Blog Management', icon: FileText },
  { id: 'analytics', label: 'Visitor & Cookie Analytics', icon: Activity },
  { id: 'settings', label: 'Settings', icon: Settings },
];

const initialData = {
  contacts: [],
  leads: [],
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

function WorkspaceNavItem({ label, icon: Icon, active, count, onSelect }) {
  return (
    <button type="button" className={`crm-nav-item${active ? ' active' : ''}`} aria-current={active ? 'page' : undefined} onClick={onSelect}>
      <Icon size={17} aria-hidden="true" />
      <span className="crm-nav-label">{label}</span>
      {count !== undefined && <span className="crm-nav-count">{count}</span>}
    </button>
  );
}

function WorkspaceBreadcrumb({ workspace, section }) {
  return (
    <div className="crm-breadcrumb">
      <span className="crm-breadcrumb-root">{workspace}</span>
      <span className="crm-breadcrumb-separator" aria-hidden="true">/</span>
      <strong>{section}</strong>
    </div>
  );
}

const birthdayNames = new Intl.ListFormat('en-IN', { style: 'long', type: 'conjunction' });

function WorkspaceBirthdays() {
  const [birthdays, setBirthdays] = useState(null);

  useEffect(() => {
    let controller;
    let nextRefresh;
    async function loadBirthdays() {
      clearTimeout(nextRefresh);
      controller?.abort();
      controller = new AbortController();
      const { signal } = controller;
      try {
        const data = await apiRequest('/employees/birthdays', { cache: 'no-store', signal });
        if (signal.aborted) return;
        setBirthdays(data);
        nextRefresh = setTimeout(() => {
          setBirthdays(null);
          void loadBirthdays();
        }, Math.max(1000, data.refreshAfterMs));
      } catch (error) {
        if (signal.aborted) return;
        setBirthdays(null);
        if (error.status !== 401 && error.status !== 403) nextRefresh = setTimeout(loadBirthdays, 60_000);
      }
    }
    function refreshOnReturn() {
      if (document.visibilityState === 'visible') void loadBirthdays();
    }
    void loadBirthdays();
    document.addEventListener('visibilitychange', refreshOnReturn);
    window.addEventListener('focus', refreshOnReturn);
    return () => {
      controller?.abort();
      clearTimeout(nextRefresh);
      document.removeEventListener('visibilitychange', refreshOnReturn);
      window.removeEventListener('focus', refreshOnReturn);
    };
  }, []);

  const { personal, colleagues = [] } = birthdays || {};
  if (!personal && !colleagues.length) return null;

  return (
    <section aria-label="Workplace birthdays" aria-live="polite" className="mb-5 flex items-start gap-3 rounded-2xl border border-[#f0ddcf] bg-[#fff6ef] p-4 sm:gap-4 sm:p-5">
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#f8e0d0] text-[#9e4c27]">
        <Cake size={19} aria-hidden="true" />
      </span>
      <div className="min-w-0 space-y-3 break-words text-[#53453c]">
        {personal && <div>
          <h2 className="text-base font-semibold text-[#532b19]">Happy birthday, {personal}!</h2>
          <p className="mt-1 text-sm leading-relaxed">Wishing you a wonderful day and a rewarding year ahead, from everyone at Beltus Software.</p>
        </div>}
        {colleagues.length > 0 && <div>
          <h2 className="text-base font-semibold text-[#532b19]">{colleagues.length === 1 ? 'Today’s team birthday' : 'Today’s team birthdays'}</h2>
          <p className="mt-1 text-sm leading-relaxed">Join us in wishing <strong>{birthdayNames.format(colleagues)}</strong> a happy birthday!</p>
        </div>}
      </div>
    </section>
  );
}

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
  const years = form.get('experienceYears');
  return {
    name: String(form.get('name')).trim(),
    email: String(form.get('email')).trim().toLowerCase(),
    ...(form.has('confirmWorkEmail') && { confirmWorkEmail: String(form.get('confirmWorkEmail')).trim() }),
    phone: String(form.get('phone')).trim(),
    dob: String(form.get('dob')),
    gender: String(form.get('gender')),
    department: String(form.get('department')).trim(),
    designation: cleanTitle(form.get('customDesignation') ?? form.get('designation')),
    joiningDate: String(form.get('joiningDate')),
    ...(form.has('employeeId') && !form.has('autoEmployeeId') && {
      employeeId: String(form.get('employeeId')).trim().toUpperCase(),
    }),
    employmentType: String(form.get('employmentType')),
    ...(years != null && years !== '' && {
      experience: {
        years: Number(years),
        employer: String(form.get('previousEmployer') || '').trim(),
        designation: String(form.get('previousDesignation') || '').trim(),
        startDate: String(form.get('previousStartDate') || ''),
        endDate: String(form.get('previousEndDate') || ''),
      },
    }),
    address: String(form.get('address')).trim(),
    permanentAddress: String(form.get('permanentAddress') || '').trim(),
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

function employeeRequestBody(payload, form) {
  const slips = form.getAll('previousSalarySlip').filter((file) => file.name);
  if (!slips.length) return JSON.stringify(payload);
  const body = new FormData();
  body.append('profile', JSON.stringify(payload));
  for (const slip of slips) body.append('previousSalarySlip', slip);
  return body;
}

function experienceRows(experience) {
  if (!experience) return [['Experience', 'Not recorded']];
  if (experience.years === 0) return [['Experience', 'No previous experience']];
  return [
    ['Experience', `${experience.years} ${experience.years === 1 ? 'year' : 'years'}`],
    ['Previous employer', experience.employer],
    ['Previous job title', experience.designation],
    ['Previous job start date', experience.startDate || 'Not provided'],
    ['Previous job end date', experience.endDate || 'Not provided'],
  ];
}

function PreviousSalarySlipLinks({ slipIds = [], employeeId = 'me' }) {
  if (!slipIds.length) return null;
  const path = `${apiBase}/employees/${encodeURIComponent(employeeId)}/previous-salary-slip`;
  return <div className="flex flex-wrap gap-2">
    {slipIds.map((id, index) => (
      <a key={id} className="crm-secondary-button" href={`${path}?slip=${encodeURIComponent(id)}`}>
        <ArrowDownToLine size={15} /> Download previous salary slip{slipIds.length > 1 ? ` ${index + 1}` : ''}
      </a>
    ))}
  </div>;
}

function PreviousSalarySlipFields({ employee }) {
  const slipIds = employee?.previousSalarySlipIds ?? [];
  const availableSlots = 3 - slipIds.length;
  const [rows, setRows] = useState(availableSlots > 0 ? [0] : []);
  const nextRow = useRef(1);
  function addRow() {
    const id = nextRow.current++;
    setRows((current) => [...current, id]);
  }
  return <div className="crm-form-wide space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <span className="text-sm font-semibold">Previous salary slips (optional)</span>
      {rows.length < availableSlots && (
        <button type="button" className="crm-secondary-button" onClick={addRow}>
          <Plus size={15} /> Add New
        </button>
      )}
    </div>
    {rows.map((id, index) => (
      <div className="flex items-center gap-2" key={id}>
        <label className="min-w-0 flex-1">
          <span className="sr-only">Upload previous salary slip {slipIds.length + index + 1}</span>
          <input name="previousSalarySlip" type="file" className="min-w-0 max-w-full" accept="application/pdf,image/jpeg,image/png" />
        </label>
        {rows.length > 1 && (
          <button type="button" className="crm-icon-button" aria-label={`Remove upload field ${index + 1}`}
            onClick={() => setRows((current) => current.filter((row) => row !== id))}>
            <X size={16} />
          </button>
        )}
      </div>
    ))}
    <p className="text-xs">PDF, JPG, or PNG, up to 8 MB each. Up to three slips per employee.</p>
    <PreviousSalarySlipLinks slipIds={slipIds} employeeId={employee?.id} />
  </div>;
}

function useWorkspaceDrawer() {
  const [mobileNav, setMobileNav] = useState(false);
  const drawerRef = useRef(null);
  const drawerTriggerRef = useRef(null);

  useEffect(() => {
    if (!mobileNav) return;

    const drawer = drawerRef.current;
    const trigger = drawerTriggerRef.current;
    const narrow = window.matchMedia('(max-width: 850px)');
    if (!narrow.matches) {
      setMobileNav(false);
      return;
    }
    const focusDrawer = () => {
      if (!drawer.contains(document.activeElement)) {
        drawer.querySelector('.crm-drawer-close')?.focus({ preventScroll: true });
      }
    };
    const focusFrame = requestAnimationFrame(focusDrawer);
    drawer.addEventListener('transitionend', focusDrawer);

    const closeOnWideLayout = () => {
      if (!narrow.matches) setMobileNav(false);
    };
    const handleKey = (event) => {
      if (event.key === 'Escape') {
        setMobileNav(false);
      } else if (event.key === 'Tab') {
        const controls = [...drawer.querySelectorAll('a[href], button:not(:disabled)')];
        const first = controls[0];
        const last = controls.at(-1);
        const active = document.activeElement;
        if (!drawer.contains(active) || (event.shiftKey ? active === first : active === last)) {
          event.preventDefault();
          (event.shiftKey ? last : first)?.focus();
        }
      }
    };

    narrow.addEventListener('change', closeOnWideLayout);
    document.addEventListener('keydown', handleKey);
    return () => {
      cancelAnimationFrame(focusFrame);
      drawer.removeEventListener('transitionend', focusDrawer);
      narrow.removeEventListener('change', closeOnWideLayout);
      document.removeEventListener('keydown', handleKey);
      if (narrow.matches) trigger?.focus({ preventScroll: true });
    };
  }, [mobileNav]);

  return { mobileNav, setMobileNav, drawerRef, drawerTriggerRef };
}

export default function PortalDashboard({ initialSection = 'overview' }) {
  const router = useRouter();
  const [session, setSession] = useState(null);
  const [employeeProfile, setEmployeeProfile] = useState(null);
  const [data, setData] = useState(initialData);
  const [clients, setClients] = useState([]);
  const [clientListLoading, setClientListLoading] = useState(false);
  const [clientListError, setClientListError] = useState('');
  const [clientListVersion, setClientListVersion] = useState(0);
  const [projects, setProjects] = useState([]);
  const [section, setSection] = useState(initialSection);
  const [payrollAccess, setPayrollAccess] = useState(null);
  const [attendanceAccess, setAttendanceAccess] = useState(null);
  const attendanceUser = session?.role !== 'client' ? session?.id : null;
  useEffect(() => {
    if (!attendanceUser) return;
    const controller = new AbortController();
    function readAccess() {
      apiRequest('/attendance/access', { signal: controller.signal })
        .then((access) => { if (!controller.signal.aborted) setAttendanceAccess(access); })
        .catch(() => { if (!controller.signal.aborted) setAttendanceAccess(null); });
    }
    readAccess();
    window.addEventListener('focus', readAccess);
    return () => { controller.abort(); window.removeEventListener('focus', readAccess); };
  }, [attendanceUser]);
  const [query, setQuery] = useState('');
  const [showAdd, setShowAdd] = useState(false);
  const [showTaskForm, setShowTaskForm] = useState(false);
  const [showEmployeeForm, setShowEmployeeForm] = useState(false);
  const [offerEmployee, setOfferEmployee] = useState(null);
  const [showClientForm, setShowClientForm] = useState(false);
  const [clientNotice, setClientNotice] = useState('');
  const [editingClient, setEditingClient] = useState(null);
  const [selectedEmployee, setSelectedEmployee] = useState(null);
  const [editingEmployee, setEditingEmployee] = useState(null);
  const [openEmployeeActions, setOpenEmployeeActions] = useState(null);
  const [employeeQuery, setEmployeeQuery] = useState('');
  const [employeeNotice, setEmployeeNotice] = useState('');
  const [employeeSuccess, setEmployeeSuccess] = useState(null);
  const { mobileNav, setMobileNav, drawerRef, drawerTriggerRef } = useWorkspaceDrawer();
  const [ready, setReady] = useState(false);
  const contentRef = useRef(null);
  const workspaceConnection = useRef(null);
  const employeeRequest = useRef(null);
  const [employeeListLoading, setEmployeeListLoading] = useState(false);
  const [employeeListError, setEmployeeListError] = useState('');
  const [savedDesignations, setSavedDesignations] = useState([]);
  const hasPendingEmployeeInvitation = data.employees.some((employee) => invitationInProgress(employee.invitationStatus));

  const refreshEmployees = useCallback(async () => {
    employeeRequest.current?.abort();
    const controller = new AbortController();
    employeeRequest.current = controller;
    setEmployeeListLoading(true);
    try {
      const { employees, designations = [] } = await apiRequest('/employees', { cache: 'no-store', signal: controller.signal });
      if (controller.signal.aborted) return;
      setData((current) => ({ ...current, employees }));
      setSavedDesignations(designations);
      setEmployeeListError('');
    } catch {
      if (!controller.signal.aborted) setEmployeeListError('Could not refresh employees. The list may be out of date.');
    } finally {
      if (employeeRequest.current === controller) {
        employeeRequest.current = null;
        setEmployeeListLoading(false);
      }
    }
  }, []);

  const updateEmployeeRows = (change) => {
    setData((current) => ({ ...current, employees: change(current.employees) }));
    // Replace any pre-edit request with one that includes the committed change.
    if (employeeRequest.current) void refreshEmployees();
  };

  useEffect(() => {
    if (!ready || section !== 'employees' || session?.role !== 'admin' || session.quoteClientAdmin) return;
    void refreshEmployees();
    window.addEventListener('focus', refreshEmployees);
    return () => {
      window.removeEventListener('focus', refreshEmployees);
      employeeRequest.current?.abort();
    };
  }, [ready, section, session?.role, session?.quoteClientAdmin, refreshEmployees]);

  useEffect(() => {
    if (section !== 'employees' || !hasPendingEmployeeInvitation) return;
    const timer = setInterval(() => {
      if (!employeeRequest.current) void refreshEmployees();
    }, 4000);
    return () => clearInterval(timer);
  }, [section, hasPendingEmployeeInvitation, refreshEmployees]);

  useEffect(() => {
    if (!employeeSuccess) return;
    const timer = setTimeout(() => setEmployeeSuccess(null), 5000);
    return () => clearTimeout(timer);
  }, [employeeSuccess]);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    let onStorage;
    const applySavedWorkspace = (raw) => {
      if (!active || !raw) return;
      try {
        const { contacts, leads, tasks, settings } = JSON.parse(raw);
        if (![contacts, leads, tasks].every(Array.isArray) || !settings || typeof settings !== 'object') return;
        setData((current) => {
          if (JSON.stringify({ contacts: current.contacts, leads: current.leads, tasks: current.tasks, settings: current.settings }) === raw) return current;
          return { ...current, contacts, leads, tasks, settings };
        });
      } catch { /* Ignore malformed browser storage. */ }
    };
    (async () => {
      try {
        const user = await getPortalSession();
        if (!active) return;
        setSession(user);
        if (user.quoteClientAdmin) setSection('quotes');
        if (user.role === 'admin' && !user.quoteClientAdmin) {
          apiRequest('/payroll/access', { cache: 'no-store' }).then((access) => {
            if (active) setPayrollAccess(access);
          }).catch(() => { if (active) setPayrollAccess({ unavailable: true }); });
        }
        if (user.role === 'employee') setEmployeeProfile(user.employeeProfile || {});
        let saved = null;
        const storageKey = workspaceStorageKey(user);
        workspaceConnection.current = await connectLocalWorkspace(user, applySavedWorkspace, controller.signal);
        if (!active) return;
        try {
          const raw = workspaceConnection.current ? workspaceConnection.current.initialValue : window.localStorage.getItem(storageKey);
          saved = JSON.parse(raw || 'null');
        } catch { /* Keep the starter CRM data if local data is unreadable. */ }
        if (user.role === 'admin') {
          const clientResult = await apiRequest('/clients');
          if (!active) return;
          setClients(clientResult.clients);
        }
        let projectRecords = [];
        if (['admin', 'employee'].includes(user.role)) {
          try {
            const projectResult = await apiRequest('/projects', { cache: 'no-store' });
            projectRecords = projectResult.projects || [];
          } catch { /* The project panel will show an empty state if the API is unavailable. */ }
        }
        if (!active) return;
        setProjects(projectRecords);
        if (user.role === 'employee' || user.quoteClientAdmin) {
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
              jobTitle: saved?.settings?.jobTitle ?? user.employeeProfile?.designation ?? (user.quoteClientAdmin ? 'Admin' : 'Employee'),
              phone: saved?.settings?.phone ?? user.employeeProfile?.phone ?? '',
              avatar: user.profileImage || saved?.settings?.avatar || '',
            },
          });
        } else {
          const contacts = Array.isArray(saved?.contacts)
            ? saved.contacts.filter(({ id }) => !starterContactIds.has(id))
            : initialData.contacts;
          setData({
            ...initialData,
            ...(saved?.leads && saved?.tasks ? saved : {}),
            contacts,
            employees: [],
            settings: { ...initialData.settings, ...(saved?.settings || {}), avatar: user.profileImage || saved?.settings?.avatar || '' },
          });
        }
        onStorage = (event) => {
          if (event.storageArea === window.localStorage && event.key === storageKey && !workspaceConnection.current) applySavedWorkspace(event.newValue);
        };
        window.addEventListener('storage', onStorage);
        setReady(true);
      } catch {
        if (active) router.replace('/login');
      }
    })();
    return () => {
      active = false;
      controller.abort();
      if (onStorage) window.removeEventListener('storage', onStorage);
    };
  }, [router]);

  useEffect(() => {
    if (ready) {
      const { employees: _employees, ...localData } = data;
      const storageKey = workspaceStorageKey(session);
      const snapshot = JSON.stringify(localData);
      if (workspaceConnection.current) workspaceConnection.current.save(snapshot);
      else window.localStorage.setItem(storageKey, snapshot);
    }
  }, [data, ready, session]);

  useEffect(() => {
    contentRef.current?.scrollTo({ top: 0, behavior: 'auto' });
  }, [section]);

  useEffect(() => {
    if (!ready || section !== 'clients' || !['admin', 'employee'].includes(session?.role)) return;
    const controller = new AbortController();
    setClientListLoading(true);
    setClientListError('');
    apiRequest(session.role === 'admin' ? '/clients' : '/quotes/clients', { cache: 'no-store', signal: controller.signal })
      .then((result) => {
        if (!controller.signal.aborted) setClients(result.clients || []);
      })
      .catch((error) => {
        if (!controller.signal.aborted) setClientListError(error.message || 'Could not load client accounts.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setClientListLoading(false);
      });
    return () => controller.abort();
  }, [ready, section, session?.role, clientListVersion]);

  const rememberClient = (client) => {
    setClients((current) => [client, ...current.filter(({ id }) => id !== client.id)]);
    if (session?.role === 'employee') setClientListVersion((version) => version + 1);
  };

  const filteredContacts = useMemo(() => data.contacts.filter((person) => `${person.name} ${person.company} ${person.email} ${person.status}`.toLowerCase().includes(query.toLowerCase())), [data.contacts, query]);
  const openProjects = projects.filter((project) => !['Completed', 'Declined'].includes(project.status));
  const pipelineValue = openProjects.reduce((sum, project) => sum + (Number(project.estimatedValue) || 0), 0);
  const completeTask = (id) => setData((current) => ({ ...current, tasks: current.tasks.map((task) => task.id === id ? { ...task, done: !task.done } : task) }));
  const deleteTask = (task) => {
    if (!window.confirm(`Delete “${task.title}”?`)) return;
    setData((current) => ({ ...current, tasks: current.tasks.filter(({ id }) => id !== task.id) }));
  };
  const addTask = (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const task = {
      id: crypto.randomUUID(),
      title: String(form.get('title')).trim(),
      related: String(form.get('related')).trim(),
      date: String(form.get('date')),
      priority: String(form.get('priority')),
      done: false,
    };
    setData((current) => ({ ...current, tasks: [task, ...current.tasks] }));
    setShowTaskForm(false);
  };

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
    payload.offerLetter = readOfferLetter(form);
    let result;
    try { result = await apiRequest('/employees', { method: 'POST', body: employeeRequestBody(payload, form) }); }
    catch (error) {
      if (error.code === 'EMPLOYEE_ID_EXISTS') void refreshEmployees();
      const message = error.fields?.[0]?.message || error.message || 'Could not create employee account.';
      setEmployeeNotice(message);
      return message;
    }
    const { employee } = result;
    setSavedDesignations((names) => employmentOptions([...names, employee.designation]));
    updateEmployeeRows((rows) => [employee, ...rows.filter((item) => item.id !== employee.id)]);
    setShowEmployeeForm(false);
    setEmployeeQuery('');
    setSection('employees');
    setEmployeeSuccess({ title: 'Employee account created', employee });
    const emailNotice = employeeEmailNotice(employee.invitationStatus);
    const offerNotice = {
      failed: 'Open Offer letter to review the email failure and retry.',
      sent: 'The email provider accepted the offer letter.',
      sending: 'The offer letter email is being sent.',
      pending: 'The offer letter email is queued.',
    }[employee.offerLetterEmail?.status];
    setEmployeeNotice(`Created ${employee.employeeId}. ${emailNotice} The offer letter is available in the employee portal. ${offerNotice || ''}`);
    return '';
  };

  const saveClient = async (form) => {
    const payload = clientFormPayload(form);
    const password = String(form.get('password') || '');
    if (editingClient && password) payload.password = password;

    if (editingClient) {
      const { client } = await apiRequest(`/clients/${editingClient.id}`, { method: 'PATCH', body: JSON.stringify(payload) });
      setClients((current) => current.map((item) => item.id === client.id ? client : item));
      setClientNotice(`Updated client ${client.clientId}.`);
    } else {
      const { client } = await apiRequest('/clients', { method: 'POST', body: { ...payload, sendInvitation: true } });
      rememberClient(client);
      setClientNotice(`Created client ${client.clientId}. ${clientInvitationNotice(client.invitationStatus)}`);
    }
    setShowClientForm(false);
    setEditingClient(null);
  };

  const retryClientInvitation = async (client) => {
    if (client.legacyInvitation && !window.confirm(`Send new sign-in details to ${client.email}? This will replace the account’s existing password.`)) return;
    try {
      const { invitationStatus, legacyInvitation } = await apiRequest(`/clients/${client.id}/retry-invitation`, {
        method: 'POST', body: { replaceLegacyPassword: Boolean(client.legacyInvitation) },
      });
      setClients((current) => current.map((item) => item.id === client.id ? { ...item, invitationStatus, legacyInvitation } : item));
      setClientNotice(`${client.clientId} · ${clientInvitationNotice(invitationStatus)}`);
    } catch (error) {
      setClientNotice(error.message || 'Could not retry the client sign-in email.');
    }
  };

  const setClientStatus = async (client) => {
    const status = client.status === 'Active' ? 'Inactive' : 'Active';
    try {
      const { client: updated } = await apiRequest(`/clients/${client.id}`, { method: 'PATCH', body: JSON.stringify({ status }) });
      setClients((current) => current.map((item) => item.id === client.id ? updated : item));
    } catch (error) { setClientNotice(error.message || 'Could not update client status.'); }
  };

  const deleteClient = async (client) => {
    if (!window.confirm(`Permanently delete client account ${client.clientId} for ${client.name}? The account and sign-in data will be deleted. Quotes, invoices and projects will be kept.`)) return;
    try {
      await apiRequest(`/clients/${client.id}`, { method: 'DELETE' });
      setClients((current) => current.filter((item) => item.id !== client.id));
      setClientNotice(`Deleted client ${client.clientId}.`);
    } catch (error) { setClientNotice(error.message || 'Could not delete client.'); }
  };

  const updateEmployee = async (event) => {
    event.preventDefault();
    if (!editingEmployee) return;
    const form = new FormData(event.currentTarget);
    const updates = readEmployeeForm(form);
    if (updates.employeeId === editingEmployee.employeeId) delete updates.employeeId;
    if (updates.dob === event.currentTarget.elements.namedItem('dob').dataset.initialDate) delete updates.dob;
    if (updates.uan === event.currentTarget.elements.namedItem('uan').defaultValue) delete updates.uan;
    const password = String(form.get('password') || '');
    if (password) updates.password = password;
    let result;
    try { result = await apiRequest(`/employees/${editingEmployee.id}`, { method: 'PATCH', body: employeeRequestBody(updates, form) }); }
    catch (error) {
      if (error.code === 'EMPLOYEE_ID_EXISTS') void refreshEmployees();
      const message = error.fields?.[0]?.message || error.message || 'Could not update employee account.';
      setEmployeeNotice(message);
      return message;
    }
    const { employee, releasedEmployeeNumber } = result;
    setSavedDesignations((names) => employmentOptions([...names, employee.designation]));
    updateEmployeeRows((rows) => rows.map((item) => item.id === editingEmployee.id ? employee : item));
    const notice = employee.employeeId === editingEmployee.employeeId
      ? `Updated ${employee.employeeId}.`
      : `Employee ID changed to ${employee.employeeId}.`;
    setEmployeeNotice(releasedEmployeeNumber
      ? `${notice} You can reuse number ${releasedEmployeeNumber} with another employee’s joining date.`
      : notice);
    setEditingEmployee(null);
    setShowEmployeeForm(false);
    setEmployeeQuery('');
    setEmployeeSuccess({ title: 'Employee details saved', employee });
    return '';
  };

  const resendEmployeeSignIn = async (employee) => {
    if (!window.confirm(`Send the Employee ID and a new password to ${employee.email}? The new password will replace the current one after the email provider accepts the message.`)) return;
    setOpenEmployeeActions(null);
    try {
      const { invitationStatus } = await apiRequest(`/employees/${employee.id}/retry-invitation`, {
        method: 'POST', body: { retryPending: employee.invitationStatus === 'Pending' },
      });
      updateEmployeeRows((rows) => rows.map((item) => item.id === employee.id ? { ...item, invitationStatus } : item));
      setEmployeeNotice(`${employee.employeeId} · ${employeeEmailNotice(invitationStatus)}`);
    } catch (error) {
      setEmployeeNotice(error.message || 'Could not resend the sign-in email.');
    }
  };

  const toggleEmployeeStatus = (employee) => {
    const status = employee.status === 'Active' ? 'Inactive' : 'Active';
    apiRequest(`/employees/${employee.id}`, { method: 'PATCH', body: JSON.stringify({ status }) })
      .then(({ employee: updated }) => {
        updateEmployeeRows((rows) => rows.map((item) => item.id === employee.id ? updated : item));
        setEmployeeNotice(`${employee.employeeId} is now ${status.toLowerCase()}.`);
        setOpenEmployeeActions(null);
      }).catch((error) => setEmployeeNotice(error.message || 'Could not update employee status.'));
  };

  const deleteEmployee = (employee) => {
    if (!window.confirm(`Permanently delete ${employee.name} (${employee.employeeId})? This removes their account, documents, attendance, payroll history and payslips. Their email and employee number will be available again. This cannot be undone.`)) return;
    apiRequest(`/employees/${employee.id}`, { method: 'DELETE' })
      .then(({ fileCleanupFailed }) => {
        updateEmployeeRows((rows) => rows.filter((item) => item.id !== employee.id));
        setEmployeeNotice(`Deleted ${employee.employeeId}.${fileCleanupFailed ? ' Some Cloudinary files could not be removed. Check file storage.' : ''}`);
        setOpenEmployeeActions(null);
      }).catch((error) => setEmployeeNotice(error.message || 'Could not delete employee.'));
  };

  const employeeSearch = employeeQuery.trim().toLowerCase();
  const filteredEmployees = useMemo(() => data.employees
    .filter((employee) => `${employee.name} ${employee.employeeId} ${employee.email} ${employee.department || ''} ${employee.designation || ''}`.toLowerCase().includes(employeeSearch))
    .sort((a, b) => compareEmployeeIds(a.employeeId, b.employeeId)), [data.employees, employeeSearch]);
  const updateSettings = (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setData((current) => ({ ...current, settings: { ...current.settings, displayName: String(form.get('displayName')).trim(), jobTitle: String(form.get('jobTitle')).trim(), phone: String(form.get('phone')).trim() } }));
    setEmployeeNotice('Your profile settings have been saved.');
    setSection('overview');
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
  const selectSection = (id) => {
    setSection(id);
    setMobileNav(false);
    if (id === 'payroll' && window.location.pathname !== '/employee-payments') router.push('/employee-payments');
    if (id !== 'payroll' && window.location.pathname === '/employee-payments') window.history.replaceState(null, '', '/portal');
  };
  if (!ready) return <BeltusLoading workspace />;
  if (session?.role === 'client') return <ClientPortal session={session} onLogout={logout} />;

  return (
    <div className="crm-shell">
      <aside id="crm-navigation" ref={drawerRef} role={mobileNav ? 'dialog' : undefined} aria-modal={mobileNav || undefined} aria-label="Workspace navigation" className={`crm-sidebar ${mobileNav ? 'crm-sidebar-open' : ''}`}>
        <div className="crm-brand"><Logo href="/" showText={false} size={48} className="crm-brand-logo" /><span className="crm-brand-copy"><strong>Beltus</strong><span className="crm-brand-sub">{session?.role === 'admin' ? 'Admin Workspace' : 'Employee Workspace'}</span></span></div>
        <div className="crm-workspace-label">WORKSPACE<button className="crm-icon-button crm-drawer-close" type="button" aria-label="Close sidebar" onClick={() => setMobileNav(false)}><X size={18} /></button></div>
        <nav className="crm-nav" aria-label="CRM sections">
          {sections.filter(({ id }) => {
            if (id === 'attendance-management') return attendanceAccess?.canManage;
            if (id === 'attendance') return attendanceAccess?.canMark;
            if (session?.quoteClientAdmin) return ['quotes', 'clients', 'settings'].includes(id);
            if (id === 'payroll') return session?.role === 'admin';
            if (id === 'my-salary') return session?.role === 'employee';
            return session?.role === 'admin' || ['overview', 'packages', 'quotes', 'clients', 'leads', 'settings'].includes(id);
          }).map(({ id, label, icon }) => (
            <WorkspaceNavItem
              key={id}
              icon={icon}
              label={id === 'leads' && session?.role === 'employee' ? 'Projects' : label}
              active={section === id}
              count={id === 'tasks' ? data.tasks.filter((task) => !task.done).length : undefined}
              onSelect={() => selectSection(id)}
            />
          ))}
        </nav>
        <div className="crm-sidebar-bottom"><div className="crm-user"><ProfileAvatar settings={data.settings} fallback={session?.email} /><span className="crm-user-detail"><strong>{data.settings.displayName}</strong><small>{session?.email}</small></span><button className="crm-icon-button crm-logout" type="button" onClick={logout} aria-label="Log out"><LogOut size={16} /></button></div></div>
      </aside>

      <main className="crm-main" inert={mobileNav}>
        <header className="crm-topbar"><button ref={drawerTriggerRef} className="crm-icon-button crm-menu-button" type="button" onClick={() => setMobileNav(!mobileNav)} aria-label="Open navigation" aria-controls="crm-navigation" aria-expanded={mobileNav}><Menu size={19} /></button><WorkspaceBreadcrumb workspace="Workspace" section={section === 'leads' && session?.role === 'employee' ? 'Projects' : sections.find((item) => item.id === section)?.label} /><div className="crm-top-actions"><span className="crm-today"><CalendarDays size={15} />{todayLabel}</span><button type="button" className="crm-top-avatar" aria-label="Open profile settings" onClick={() => selectSection('settings')}><ProfileAvatar settings={data.settings} fallback={session?.email} /></button></div></header>

        <div className="crm-content" ref={contentRef}>
          {['admin', 'employee'].includes(session?.role) && <WorkspaceBirthdays key={session.id} />}
          {section === 'overview' && employeeNotice && <div className="crm-employee-notice" role="status">{employeeNotice}<button type="button" onClick={() => setEmployeeNotice('')} aria-label="Dismiss notice"><X size={14} /></button></div>}
          {section === 'overview' && session?.role === 'employee' && <EmployeeOverview employee={employeeProfile || {}} session={session} settings={data.settings} onOpenSettings={() => setSection('settings')} />}

          {section === 'overview' && session?.role === 'admin' && <>
            <div className="crm-page-heading crm-overview-heading">
              <div className="crm-eyebrow">YOUR BUSINESS AT A GLANCE</div>
              <h1>Good day, {data.settings.displayName.split(/\s+/)[0]}</h1>
              <button className="crm-primary-button" onClick={() => setShowAdd(true)} type="button"><Plus size={17} /> Add contact</button>
              <p>Here’s what’s happening with your customers and sales.</p>
            </div>
            <div className="crm-stats-grid">
              <StatCard title="Total contacts" value={data.contacts.length} hint="People in your workspace" icon={Users} tone="peach" trend="Across all relationships" />
              <StatCard title="Open projects" value={openProjects.length} hint="Projects in active workflow" icon={BriefcaseBusiness} tone="lavender" trend={`${projects.filter((project) => project.status === 'Completed').length} completed`} />
              <StatCard title="Pipeline value" value={money(pipelineValue)} hint="Value of open deals" icon={CircleDollarSign} tone="mint" trend="Across active opportunities" />
              <StatCard title="Tasks to follow up" value={data.tasks.filter((task) => !task.done).length} hint="Keep the momentum going" icon={ClipboardList} tone="sky" trend={`${data.tasks.filter((task) => task.done).length} completed`} />
            </div>
            <div className="crm-overview-grid"><section className="crm-panel crm-pipeline-panel"><PanelHeading title="Sales pipeline" caption="Track incoming client work through delivery" action="View projects" onAction={() => setSection('leads')} /><div className="crm-stage-summary">{['Pending Review', 'Assigned', 'In Progress', 'Submitted'].map((stage) => { const stageProjects = projects.filter((project) => project.status === stage); const amount = stageProjects.reduce((sum, project) => sum + (Number(project.estimatedValue) || 0), 0); return <div className="crm-stage" key={stage}><span className={`crm-stage-dot stage-${stage === 'Pending Review' ? 'new' : stage === 'In Progress' ? 'proposal' : stage === 'Submitted' ? 'qualified' : 'won'}`} /> <span>{stage}</span><strong>{stageProjects.length}</strong><small>{money(amount)}</small></div>; })}</div><div className="crm-deal-list">{openProjects.slice(0, 3).map((project) => <div className="crm-deal-row" key={project._id}><div className="crm-company-avatar">{project.clientCompany?.split(/\s+/).map((word) => word[0]).slice(0, 2).join('') || 'PJ'}</div><div className="crm-deal-name"><strong>{project.clientCompany || project.clientName}</strong><small>{project.title}</small></div><span className="crm-badge badge-qualified">{project.status}</span><strong className="crm-deal-value">{money(project.estimatedValue)}</strong></div>)}</div></section>
              <section className="crm-panel crm-tasks-panel"><PanelHeading title="Your follow-ups" caption="A little follow-through goes a long way" action="All tasks" onAction={() => setSection('tasks')} /><div className="crm-task-list">{data.tasks.slice(0, 4).map((task) => <TaskRow key={task.id} task={task} onToggle={completeTask} />)}</div><button className="crm-add-task" type="button" onClick={() => setSection('tasks')}><Plus size={15} /> View and manage tasks</button></section></div>
            <section className="crm-panel crm-contacts-panel"><PanelHeading title="Recent contacts" caption="The people behind your business" action="All contacts" onAction={() => setSection('contacts')} /><ContactTable contacts={data.contacts.slice(0, 4)} /></section>
            <div className="crm-local-note"><Settings2 size={15} /><span>Projects, assignments, and activity are stored in MongoDB. Contacts and follow-ups are saved on this device.</span><button type="button" onClick={() => setData(initialData)}>Restore sample data</button></div>
          </>}

          {section === 'contacts' && <><div className="crm-page-heading"><div><div className="crm-eyebrow">RELATIONSHIP DIRECTORY</div><h1>Contacts</h1><p>Keep customer and prospect details easy to find.</p></div><button className="crm-primary-button" onClick={() => setShowAdd(true)} type="button"><Plus size={17} /> Add contact</button></div><section className="crm-panel crm-full-panel"><div className="crm-list-toolbar"><div><h2>All contacts <span className="crm-count-pill">{data.contacts.length}</span></h2><p>Search and manage the people in your CRM.</p></div><label className="crm-search"><Search size={16} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search contacts…" aria-label="Search contacts" /></label></div><ContactTable contacts={filteredContacts} /></section></>}

          {section === 'employees' && <>
            <div className="crm-page-heading crm-employees-heading"><div><div className="crm-eyebrow">YOUR TEAM DIRECTORY</div><h1>Employees</h1><p>Create employee profiles and manage their details.</p></div><button className="crm-primary-button" onClick={() => { setEditingEmployee(null); setShowEmployeeForm(true); }} type="button"><Plus size={17} /> Add employee</button></div>
            {employeeNotice && <div className="crm-employee-notice" role="status">{employeeNotice}<button type="button" onClick={() => setEmployeeNotice('')} aria-label="Dismiss notice"><X size={14} /></button></div>}
            {employeeListError && <p role="alert">{employeeListError}</p>}
            <section className="crm-panel crm-full-panel crm-employee-directory" aria-busy={employeeListLoading}>
              <div className="crm-list-toolbar">
                <div>
                  <h2>Team members <span className="crm-count-pill">{employeeSearch ? `${filteredEmployees.length} of ${data.employees.length}` : data.employees.length}</span></h2>
                  <p>Employee accounts and profile information.</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <label className="crm-search"><Search size={16} /><input type="search" value={employeeQuery} onChange={(event) => setEmployeeQuery(event.target.value)} placeholder="Search by name or ID…" aria-label="Search employees" /></label>
                  <button type="button" className="crm-secondary-button" disabled={employeeListLoading} onClick={refreshEmployees}>
                    {employeeListLoading ? 'Refreshing…' : 'Refresh'}
                  </button>
                </div>
              </div>
              <div className="crm-table-wrap crm-employee-table-wrap" role="region" tabIndex={0} aria-label="Employee table"><table role="table" className="crm-responsive-table crm-table"><thead role="rowgroup"><tr role="row"><th role="columnheader" scope="col">EMPLOYEE</th><th role="columnheader" scope="col">EMPLOYEE ID</th><th role="columnheader" scope="col">DEPARTMENT</th><th role="columnheader" scope="col">EMAIL</th><th role="columnheader" scope="col">STATUS</th><th role="columnheader" scope="col" className="crm-actions-heading">ACTIONS</th></tr></thead>
                <tbody role="rowgroup">{filteredEmployees.length ? filteredEmployees.map((employee) => <tr role="row" key={employee.id}>
                  <td role="cell"><div className="crm-table-person"><span className="crm-avatar crm-avatar-orange">{employee.name.split(/\s+/).map((part) => part[0]).join('').slice(0, 2).toUpperCase()}</span><span><strong>{employee.name}</strong><small>{employee.designation}</small></span></div></td>
                  <td role="cell" data-label="Employee ID">{employee.employeeId}</td><td role="cell" data-label="Department">{employee.department}</td><td role="cell" data-label="Email"><a href={`mailto:${employee.email}`}>{employee.email}</a>{employee.invitationStatus && <small className="block">Sign-in email: {employee.invitationStatus}</small>}</td>
                  <td role="cell" data-label="Status"><span className={`crm-contact-status ${employee.status === 'Active' ? 'customer' : 'inactive'}`}><i />{employee.status}</span></td>
                  <td role="cell" className="crm-actions-cell"><div className="crm-employee-actions"><button className="crm-employee-actions-trigger" type="button" aria-label={`Actions for ${employee.name}`} aria-expanded={openEmployeeActions === employee.id} onClick={() => setOpenEmployeeActions((current) => current === employee.id ? null : employee.id)}><MoreHorizontal size={21} /></button>
                    {openEmployeeActions === employee.id && <div className="crm-employee-actions-menu" role="menu">
                      <button type="button" role="menuitem" onClick={() => { setSelectedEmployee(employee); setOpenEmployeeActions(null); }}>View Profile</button>
                      <button type="button" role="menuitem" onClick={() => { setEditingEmployee(employee); setShowEmployeeForm(true); setOpenEmployeeActions(null); }}><Pencil size={15} /> Edit Details</button>
                      {employee.status === 'Active' && <button type="button" role="menuitem" onClick={() => { setOfferEmployee(employee); setOpenEmployeeActions(null); }}><FileText size={15} /> Offer letter</button>}
                      {employee.status === 'Active' && (
                        <button type="button" role="menuitem" disabled={employee.invitationStatus === 'Sending'}
                          onClick={() => resendEmployeeSignIn(employee)}>
                          <Mail size={15} /> {employee.invitationStatus === 'Pending' ? 'Retry queued sign-in email' : 'Resend Employee ID & password'}
                        </button>
                      )}
                      <button className="warning" type="button" role="menuitem" onClick={() => toggleEmployeeStatus(employee)}><UserX size={15} /> {employee.status === 'Active' ? 'Deactivate Employee' : 'Activate Employee'}</button>
                      <button className="danger" type="button" role="menuitem" onClick={() => deleteEmployee(employee)}><Trash2 size={15} /> Delete Employee</button>
                    </div>}
                  </div></td>
                </tr>) : <tr role="row"><td role="cell" colSpan="6" className="crm-empty">{employeeListLoading ? 'Loading employees…' : employeeListError ? 'Refresh to try again.' : data.employees.length ? 'No employees match your search.' : 'No employee profiles yet. Add your first team member to get started.'}</td></tr>}</tbody>
              </table></div>
            </section><div className="crm-private-note">Employee records may contain private personal information. Only enter details you need and use this demo with sample data.</div>
          </>}

          {section === 'clients' && <>
            <div className="crm-page-heading"><div><div className="crm-eyebrow">CLIENT ACCOUNTS</div><h1>Clients</h1><p>{session.role === 'admin' ? 'Create client login accounts and manage their access.' : 'Register client accounts and view their Client IDs.'}</p></div><button className="crm-primary-button" onClick={() => { setEditingClient(null); setShowClientForm(true); }} type="button"><Plus size={17} /> Add client</button></div>
            {clientNotice && <div className="crm-employee-notice" role="status">{clientNotice}<button type="button" onClick={() => setClientNotice('')} aria-label="Dismiss notice"><X size={14} /></button></div>}
            {session.role === 'employee' && <section className="crm-panel crm-full-panel">
              <div className="crm-list-toolbar">
                <div><h2>Client accounts <span className="crm-count-pill">{clients.length}</span></h2></div>
                <button className="crm-secondary-button" disabled={clientListLoading} type="button" onClick={() => setClientListVersion((version) => version + 1)}>Refresh</button>
              </div>
              {clientListLoading && <p role="status">Loading client accounts…</p>}
              {clientListError && <p className="crm-package-error" role="alert">{clientListError}</p>}
              <div className="crm-table-wrap" role="region" tabIndex={0} aria-label="Client table">
                <table role="table" className="crm-responsive-table crm-table">
                  <thead role="rowgroup"><tr role="row"><th role="columnheader" scope="col">CLIENT</th><th role="columnheader" scope="col">CLIENT ID</th><th role="columnheader" scope="col">COMPANY</th><th role="columnheader" scope="col">EMAIL</th></tr></thead>
                  <tbody role="rowgroup">
                    {clients.map((client) => <tr role="row" key={client.id}>
                      <td role="cell"><strong>{client.name}</strong></td><td role="cell" data-label="Client ID">{client.clientId}</td><td role="cell" data-label="Company">{client.company || '—'}</td>
                      <td role="cell" data-label="Email"><a href={`mailto:${client.email}`}>{client.email}</a></td>
                    </tr>)}
                    {!clients.length && !clientListLoading && !clientListError && <tr role="row"><td role="cell" colSpan={4} className="crm-empty">No active client accounts yet.</td></tr>}
                  </tbody>
                </table>
              </div>
            </section>}
            {session.role === 'admin' && <section className="crm-panel crm-full-panel"><div className="crm-list-toolbar"><div><h2>Client accounts <span className="crm-count-pill">{clients.length}</span></h2><p>Each client receives a unique ID and private login.</p></div><button className="crm-secondary-button" disabled={clientListLoading} type="button" onClick={() => setClientListVersion((version) => version + 1)}>Refresh</button></div>
              {clientListLoading && <p role="status">Loading client accounts…</p>}
              {clientListError && <p className="crm-package-error" role="alert">{clientListError}</p>}
              <div className="crm-table-wrap" role="region" tabIndex={0} aria-label="Client table"><table role="table" className="crm-responsive-table crm-table"><thead role="rowgroup"><tr role="row"><th role="columnheader" scope="col">CLIENT</th><th role="columnheader" scope="col">CLIENT ID</th><th role="columnheader" scope="col">COMPANY</th><th role="columnheader" scope="col">EMAIL</th><th role="columnheader" scope="col">SERVICE</th><th role="columnheader" scope="col">STATUS</th><th role="columnheader" scope="col">ACTIONS</th></tr></thead><tbody role="rowgroup">{clients.length ? clients.map((client) => <tr role="row" key={client.id}><td role="cell"><div className="crm-table-person"><span className="crm-avatar crm-avatar-orange">{client.name.split(/\s+/).map((part) => part[0]).join('').slice(0, 2).toUpperCase()}</span><span><strong>{client.name}</strong><small>{client.phone || 'No phone added'}</small></span></div></td><td role="cell" data-label="Client ID">{client.clientId}{client.invitationStatus && <small className="block">Sign-in email: {client.invitationStatus}</small>}</td><td role="cell" data-label="Company">{client.company}</td><td role="cell" data-label="Email"><a href={`mailto:${client.email}`}>{client.email}</a></td><td role="cell" data-label="Service">{client.service || '—'}</td><td role="cell" data-label="Status"><span className={`crm-contact-status ${client.status === 'Active' ? 'customer' : 'inactive'}`}><i />{client.status}</span></td><td role="cell"><div className="flex flex-wrap items-center gap-2"><button type="button" className="crm-secondary-button" onClick={() => { setEditingClient(client); setShowClientForm(true); }}>Edit</button>{client.status === 'Active' && (client.invitationStatus === 'Failed' || (client.legacyInvitation && client.invitationStatus === 'Sent')) && <button type="button" className="crm-secondary-button" onClick={() => retryClientInvitation(client)}>{client.legacyInvitation ? 'Send new sign-in details' : 'Retry sign-in email'}</button>}<button type="button" className="crm-secondary-button" onClick={() => setClientStatus(client)}>{client.status === 'Active' ? 'Deactivate' : 'Activate'}</button><button type="button" className="crm-secondary-button" onClick={() => deleteClient(client)}>Delete</button></div></td></tr>) : <tr role="row"><td role="cell" colSpan="7" className="crm-empty">No client accounts yet. Create the first client login to get started.</td></tr>}</tbody></table></div>
            </section>}
          </>}

          {section === 'attendance' && (attendanceAccess?.canMark ? <EmployeeAttendance /> : <p>Attendance access is unavailable.</p>)}
          {section === 'attendance-management' && (attendanceAccess?.canManage ? <AttendanceManagement /> : <p>Attendance access is unavailable.</p>)}
          {section === 'payroll' && <PayrollWorkspace access={payrollAccess} />}
          {section === 'my-salary' && session?.role === 'employee' && <MySalary />}
          {section === 'analytics' && session?.role === 'admin' && <VisitorAnalytics />}

          {section === 'leads' && <ProjectManagement session={session} projects={projects} onProjectsChange={setProjects} />}

          {section === 'tasks' && <><div className="crm-page-heading"><div><div className="crm-eyebrow">DON’T LET A GOOD CONVERSATION GO COLD</div><h1>Tasks & follow-ups</h1><p>{data.tasks.filter((task) => !task.done).length} tasks waiting for you.</p></div><button className="crm-primary-button" onClick={() => setShowTaskForm(true)} type="button"><Plus size={17} /> Add task</button></div><section className="crm-panel crm-full-panel"><div className="crm-list-toolbar"><div><h2>All follow-ups</h2><p>Mark a task complete when it’s taken care of.</p></div><span className="crm-task-progress">{data.tasks.filter((task) => task.done).length} of {data.tasks.length} done</span></div><div className="crm-task-list crm-task-list-full">
            {data.tasks.length ? data.tasks.map((task) => <TaskRow key={task.id} task={task} onToggle={completeTask} onDelete={deleteTask} />) : <p className="crm-empty">No tasks or follow-ups yet.</p>}
          </div></section></>}

          {section === 'packages' && <PackageCatalog isAdmin={session?.role === 'admin'} isEmployee={session?.role === 'employee'} />}

          {section === 'quotes' && ['admin', 'employee'].includes(session?.role) && (
            <QuoteManagement role={session.role} clients={clients} onClientCreated={rememberClient} />
          )}

          {section === 'blog' && session?.role === 'admin' && <BlogManagement />}

          {section === 'settings' && <><div className="crm-page-heading"><div><div className="crm-eyebrow">MAKE YOUR WORKSPACE YOURS</div><h1>Profile settings</h1><p>Update the name, photo, and contact details shown in your workspace.</p></div></div>{employeeNotice && <div className="crm-employee-notice" role="status">{employeeNotice}<button type="button" onClick={() => setEmployeeNotice('')} aria-label="Dismiss notice"><X size={14} /></button></div>}<section className="crm-panel crm-settings-panel"><div className="crm-settings-title"><div><h2>Your profile</h2><p>These details appear in your CRM sidebar and dashboard greeting.</p></div></div><div className="crm-photo-editor"><ProfileAvatar settings={data.settings} fallback={session?.email} large /><div><strong>Profile photo</strong><p>Choose a photo to personalize your account.</p><label className="crm-secondary-button crm-upload-button">Upload photo<input type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/avif" onChange={updateAvatar} /></label>{data.settings.avatar && <button className="crm-remove-photo" type="button" onClick={removeAvatar}>Remove photo</button>}</div></div><form className="crm-settings-form" onSubmit={updateSettings}><label>Profile name<input name="displayName" required defaultValue={data.settings.displayName} key={`${section}-${data.settings.displayName}`} placeholder="Your name" /></label><label>Job title<input name="jobTitle" defaultValue={data.settings.jobTitle} key={`title-${data.settings.jobTitle}`} placeholder="e.g. Workspace Admin" /></label><label>Account email<input value={session?.email || ''} readOnly /><small>This is the email on your employee account.</small></label><label>Phone number<input name="phone" type="tel" defaultValue={data.settings.phone} key={`phone-${data.settings.phone}`} placeholder="+91 …" /></label><div className="crm-form-actions"><button className="crm-primary-button" type="submit">Save profile</button></div></form></section><section className="crm-panel crm-settings-panel crm-preferences"><h2>Workspace preferences</h2><p>{session?.role === 'admin' ? 'Project records, assignments, and activity history are stored in MongoDB. Contacts, follow-ups, and workspace preferences are saved in this browser.' : 'Your profile photo is saved to your account. Display preferences are saved on this device.'}</p>{session?.role === 'admin' && <button className="crm-secondary-button" type="button" onClick={() => { setData(initialData); setEmployeeNotice('CRM sample data and profile settings have been restored.'); }}>Restore sample data</button>}</section></>}
        </div>
      </main>
      {mobileNav && <button className="crm-mobile-scrim" tabIndex={-1} aria-label="Close navigation" onClick={() => setMobileNav(false)} />}
      {showAdd && <div className="crm-modal-backdrop" role="presentation"><section className="crm-modal" role="dialog" aria-modal="true" aria-labelledby="add-contact-title"><div className="crm-modal-heading"><div><div className="crm-eyebrow">GROW YOUR RELATIONSHIPS</div><h2 id="add-contact-title">Add a contact</h2><p>Save a customer or prospect to your directory.</p></div><button className="crm-icon-button" type="button" onClick={() => setShowAdd(false)} aria-label="Close"><X size={18} /></button></div><form className="crm-contact-form" onSubmit={addContact}><label>Full name<input name="name" required placeholder="e.g. Aditi Roy" autoFocus /></label><label>Company<input name="company" required placeholder="e.g. Acme Studio" /></label><label>Email address<input name="email" type="email" required placeholder="name@company.com" /></label><label>Phone <span>(optional)</span><input name="phone" type="tel" placeholder="+91 …" /></label><div className="crm-form-actions"><button type="button" className="crm-secondary-button" onClick={() => setShowAdd(false)}>Cancel</button><button className="crm-primary-button" type="submit"><Plus size={16} /> Save contact</button></div></form></section></div>}
      {showTaskForm && <div className="crm-modal-backdrop" role="presentation">
        <section className="crm-modal" role="dialog" aria-modal="true" aria-labelledby="add-task-title"
          onKeyDown={(event) => { if (event.key === 'Escape') setShowTaskForm(false); }}>
          <div className="crm-modal-heading">
            <h2 id="add-task-title">Add task</h2>
            <button className="crm-icon-button" type="button" onClick={() => setShowTaskForm(false)} aria-label="Close"><X size={18} /></button>
          </div>
          <form className="crm-contact-form" onSubmit={addTask}>
            <label>Task title<input name="title" required pattern=".*\S.*" maxLength={160} autoFocus /></label>
            <label>Contact or project (optional)<input name="related" maxLength={160} /></label>
            <label>Due date (optional)<input name="date" type="date" /></label>
            <label>Priority<select name="priority" defaultValue="Normal"><option>Low</option><option>Normal</option><option>High</option></select></label>
            <div className="crm-form-actions">
              <button className="crm-secondary-button" type="button" onClick={() => setShowTaskForm(false)}>Cancel</button>
              <button className="crm-primary-button" type="submit">Save task</button>
            </div>
          </form>
        </section>
      </div>}
      {offerEmployee && <OfferLetterModal key={offerEmployee.id} employee={offerEmployee} onClose={() => setOfferEmployee(null)} onSaved={(employee) => {
        updateEmployeeRows((rows) => rows.map((item) => item.id === employee.id
          ? { ...item, offerLetter: employee.offerLetter, offerLetterUpdates: employee.offerLetterUpdates, offerLetterEmail: employee.offerLetterEmail } : item));
      }} />}
      {showEmployeeForm && <EmployeeForm key={editingEmployee?.id || 'new-employee'} employee={editingEmployee}
        employees={data.employees} savedDesignations={savedDesignations}
        onClose={() => { setShowEmployeeForm(false); setEditingEmployee(null); }} onSubmit={editingEmployee ? updateEmployee : addEmployee} />}
      {showClientForm && <ClientForm key={editingClient?.id || 'new-client'} client={editingClient} invitation={!editingClient} onClose={() => { setShowClientForm(false); setEditingClient(null); }} onSubmit={saveClient} />}
      {selectedEmployee && <EmployeeProfile employee={selectedEmployee} onClose={() => setSelectedEmployee(null)} />}
      {employeeSuccess && (
        <div className="pointer-events-none fixed inset-0 z-[70] grid place-items-center p-4">
          <div className="pointer-events-auto relative w-full max-w-sm rounded-2xl border border-[#eee6df] bg-white px-7 py-7 text-center text-[#262522] shadow-2xl">
            <button type="button" onClick={() => setEmployeeSuccess(null)} aria-label="Dismiss confirmation"
              className="crm-icon-button absolute right-3 top-3"><X size={18} /></button>
            <div role="status" aria-atomic="true">
              <span className="mx-auto mb-4 grid h-12 w-12 place-items-center rounded-full bg-[#fff0e5] text-[#b7502b]"><Check size={25} aria-hidden="true" /></span>
              <p className="text-xl font-semibold sm:text-2xl">{employeeSuccess.title}</p>
              <p className="mt-2 break-words text-sm text-[#6b635e]">{employeeSuccess.employee.name} · {employeeSuccess.employee.employeeId}</p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function StatCard({ title, value, hint, icon: Icon, tone, trend }) { return <article className="crm-stat-card"><div className="crm-stat-top"><span>{title}</span><span className={`crm-stat-icon tone-${tone}`}><Icon size={18} /></span></div><strong className="crm-stat-value">{value}</strong><span className="crm-stat-hint">{hint}</span><div className="crm-stat-trend"><ArrowUpRight size={14} />{trend}</div></article>; }
function PanelHeading({ title, caption, action, onAction }) { return <div className="crm-panel-heading"><div><h2>{title}</h2><p>{caption}</p></div><button type="button" onClick={onAction}>{action}<ArrowUpRight size={14} /></button></div>; }
function ContactTable({ contacts }) { return <div className="crm-table-wrap" role="region" tabIndex={0} aria-label="Contact table"><table role="table" className="crm-responsive-table crm-table"><thead role="rowgroup"><tr role="row"><th role="columnheader" scope="col">CONTACT</th><th role="columnheader" scope="col">COMPANY</th><th role="columnheader" scope="col">EMAIL</th><th role="columnheader" scope="col">STATUS</th><th role="columnheader" scope="col">SOURCE</th></tr></thead><tbody role="rowgroup">{contacts.length ? contacts.map((person) => <tr role="row" key={person.id}><td role="cell"><div className="crm-table-person"><span className={`crm-avatar crm-avatar-${person.color}`}>{person.initials}</span><span><strong>{person.name}</strong><small>{person.phone || 'Phone not added'}</small></span></div></td><td role="cell" data-label="Company">{person.company}</td><td role="cell" data-label="Email"><a href={`mailto:${person.email}`}>{person.email}</a></td><td role="cell" data-label="Status"><span className={`crm-contact-status ${person.status === 'Customer' ? 'customer' : 'lead'}`}><i />{person.status}</span></td><td role="cell" data-label="Source">{person.source}</td></tr>) : <tr role="row"><td role="cell" colSpan="5" className="crm-empty">No matching contacts. Try another search.</td></tr>}</tbody></table></div>; }
function TaskRow({ task, onToggle, onDelete }) {
  const date = /^\d{4}-\d{2}-\d{2}$/.test(task.date)
    ? new Date(`${task.date}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
    : task.date;
  return (
    <div className={`crm-task-row ${task.done ? 'is-done' : ''}`}>
      <button type="button" className={`crm-task-check ${task.done ? 'checked' : ''}`} onClick={() => onToggle(task.id)} aria-label={task.done ? 'Mark task incomplete' : 'Mark task complete'}>
        {task.done && <Check size={13} />}
      </button>
      <div className="crm-task-info"><strong>{task.title}</strong><span>{task.related}</span></div>
      {date && <span className="crm-task-date"><CalendarDays size={14} />{date}</span>}
      <span className={`crm-priority priority-${task.priority.toLowerCase()}`}><i />{task.priority}</span>
      {onDelete && (
        <button type="button" className="crm-icon-button crm-task-delete" onClick={() => onDelete(task)} title="Delete task" aria-label={`Delete task: ${task.title}`}>
          <Trash2 size={16} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

function ProfileAvatar({ settings, fallback, large = false }) {
  const letter = settings?.displayName?.trim()?.slice(0, 1).toUpperCase() || fallback?.slice(0, 1).toUpperCase() || 'A';
  const avatarUrl = typeof settings?.avatar === 'string' ? settings.avatar : settings?.avatar?.secureUrl;
  return avatarUrl
    ? <Image className={`crm-avatar-image ${large ? 'large' : ''}`} src={avatarUrl} alt="Profile" width={large ? 64 : 32} height={large ? 64 : 32} unoptimized />
    : <span className={`crm-avatar crm-avatar-orange ${large ? 'large' : ''}`}>{letter}</span>;
}

function EmployeeAddressFields({ employee, onAddressChange }) {
  const [currentAddress, setCurrentAddress] = useState(employee?.address || '');
  const [permanentAddress, setPermanentAddress] = useState(employee?.permanentAddress || '');
  const [sameAddress, setSameAddress] = useState(false);

  return (
    <div className="crm-form-wide crm-form-grid">
      <label className="!text-[11px] !text-[#36435a]">Current address
        <textarea name="address" rows={2} maxLength={500} value={currentAddress}
          onChange={(event) => {
            const value = event.target.value;
            setCurrentAddress(value);
            onAddressChange(value.trim() || sameAddress ? value : permanentAddress);
          }}
          placeholder="Street, city, state, PIN code" />
      </label>
      <div className="grid gap-1.5">
        <div className="flex min-h-4 flex-wrap items-center gap-x-3 gap-y-1">
          <label htmlFor="employee-permanent-address" className="!text-[11px] !text-[#36435a]">Permanent address</label>
          <label className="!inline-flex items-center gap-1.5 whitespace-nowrap">
            <input type="checkbox" checked={sameAddress} className="!h-3.5 !w-3.5 !p-0 shrink-0 accent-[#b7502b]"
              onChange={(event) => {
                const checked = event.target.checked;
                if (!checked) setPermanentAddress(currentAddress);
                if (checked && !currentAddress.trim()) onAddressChange('');
                setSameAddress(checked);
              }} />
            Same as current address
          </label>
        </div>
        <textarea id="employee-permanent-address" name="permanentAddress" rows={2} maxLength={500}
          readOnly={sameAddress} value={sameAddress ? currentAddress : permanentAddress}
          onChange={(event) => {
            setPermanentAddress(event.target.value);
            if (!currentAddress.trim()) onAddressChange(event.target.value);
          }}
          placeholder="Street, city, state, PIN code" />
      </div>
    </div>
  );
}

function EmployeeForm({ onClose, onSubmit, employee = null, employees = [], savedDesignations = [] }) {
  const [submitting, setSubmitting] = useState(false);
  const [workEmail, setWorkEmail] = useState(employee?.email || '');
  const suggestedEmail = employeeEmailSuggestion(workEmail);
  const [submitError, setSubmitError] = useState('');
  const errorRef = useRef(null);
  useEffect(() => {
    if (submitError) errorRef.current?.focus();
  }, [submitError]);
  const [joiningDate, setJoiningDate] = useState(employee?.joiningDate || '');
  const [experienceYears, setExperienceYears] = useState(String(employee?.experience?.years ?? ''));
  const [idPreview, setIdPreview] = useState(null);
  const [customId, setCustomId] = useState(null);
  useEffect(() => {
    if (employee || !joiningDate) return;
    const controller = new AbortController();
    apiRequest(`/employees/next-id?joiningDate=${encodeURIComponent(joiningDate)}`, {
      signal: controller.signal, cache: 'no-store',
    }).then(({ employeeId }) => {
      if (!controller.signal.aborted) setIdPreview({ joiningDate, employeeId });
    }).catch(() => {
      if (!controller.signal.aborted) setIdPreview({ joiningDate, employeeId: '' });
    });
    return () => controller.abort();
  }, [employee, joiningDate]);
  const savedSequence = employeeSequence(employee?.employeeId);
  const suggestedId = employee
    ? joiningDate && joiningDate !== employee.joiningDate && Number.isSafeInteger(savedSequence)
      ? formatEmployeeId(savedSequence, joiningDate) : employee.employeeId
    : idPreview?.joiningDate === joiningDate ? idPreview.employeeId : '';
  const shownId = customId ?? suggestedId;
  const automatic = !employee && customId === null;
  const idError = automatic || (employee && shownId === employee.employeeId && joiningDate === employee.joiningDate)
    ? '' : employeeIdError(shownId, joiningDate);
  const number = employeeSequence(shownId);
  const assigned = !automatic && !idError && employees.find((item) =>
    item.id !== employee?.id && employeeSequence(item.employeeId) === number);
  const joiningDateField = <label>
    Joining date
    <input name="joiningDate" required type="date" value={joiningDate} onChange={(event) => {
      const date = event.target.value;
      const sequence = employeeSequence(customId);
      if (date && Number.isSafeInteger(sequence)) setCustomId(formatEmployeeId(sequence, date));
      setJoiningDate(date);
      updateOfferField('joiningDate', date);
    }} />
  </label>;
  const initialDepartment = employee?.department?.trim() || '';
  const initialDesignation = cleanTitle(employee?.designation);
  const [selectedDepartment, setSelectedDepartment] = useState(initialDepartment ? `department:${initialDepartment}` : '');
  const [customDepartment, setCustomDepartment] = useState('');
  const [selectedDesignation, setSelectedDesignation] = useState(initialDesignation);
  const [customDesignation, setCustomDesignation] = useState('');
  const [offerFields, setOfferFields] = useState({ monthlySalary: '0', annualCtc: '0' });
  function updateOfferField(name, value) {
    if (employee) return;
    setOfferFields((current) => updateOfferLetterField(current, name, value));
  }
  const departmentOptions = employmentOptions([...employeeDepartments, ...employees.map((item) => item.department)], initialDepartment);
  const designationOptions = employmentOptions([
    ...employeeDesignations, ...savedDesignations, ...employees.map((item) => item.designation),
  ], initialDesignation);
  const departmentValue = (selection) => selection === 'other' ? customDepartment.trim() : selection.slice('department:'.length);
  const savedUan = /^[0-9]{12}$/.test(employee?.uan || '') ? employee.uan : '';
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
    if (idError || submitting) {
      event.preventDefault();
      if (idError) event.currentTarget.elements.namedItem('employeeId').focus();
      return;
    }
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
      <div className="crm-modal-heading"><div><div className="crm-eyebrow">TEAM & ACCESS</div><h2 id="add-employee-title">{employee ? 'Edit employee details' : 'Create employee profile'}</h2><p>{employee ? `Update ${employee.employeeId}'s profile and pay details.` : 'The employee ID is generated from the joining date.'}</p></div><button className="crm-icon-button" type="button" onClick={onClose} aria-label="Close"><X size={18} /></button></div>
      <form className="crm-contact-form crm-employee-form" onSubmit={handleSubmit} data-open-picker-on-tab={employee ? undefined : true}>
        {submitError && <div ref={errorRef} tabIndex={-1} className="crm-employee-notice" role="alert">{submitError}</div>}
        <div className="crm-form-section-label">PERSONAL DETAILS</div>
        <div className="crm-form-grid">
          <label>Full legal name<input name="name" required autoFocus defaultValue={employee?.name || ''} placeholder="As shown on official records"
            onChange={(event) => updateOfferField('fullName', event.target.value)} /></label>
          <div>
            <label>Work email<input name="email" required type="email" value={workEmail} onChange={(event) => setWorkEmail(event.target.value)}
              aria-describedby={suggestedEmail ? 'work-email-warning' : undefined} placeholder="name@company.in" /></label>
            {suggestedEmail && <div id="work-email-warning" className="mt-2 break-words text-sm text-[#96391c]" role="alert">
              Did you mean <strong>{suggestedEmail}</strong>? The ID, password and offer letter go to the work email.
              <button type="button" className="crm-secondary-button my-2" onClick={() => setWorkEmail(suggestedEmail)}>Use @gmail.com</button>
              <label>To keep the original address, re-enter it after verifying it with the employee
                <input key={workEmail} name="confirmWorkEmail" required type="email" autoComplete="off"
                  onChange={(event) => event.target.setCustomValidity(event.target.value.trim().toLowerCase() === workEmail.trim().toLowerCase() ? '' : 'The email addresses must match.')} />
              </label>
            </div>}
          </div>
          <label>Phone number<input name="phone" required type="tel" defaultValue={employee?.phone || ''} placeholder="+91 …" /></label>
          <EmployeeBirthDateField savedDate={employee?.dob} />
          <label>Gender <select name="gender" defaultValue={employee?.gender || 'Prefer not to say'}><option>Prefer not to say</option><option>Female</option><option>Male</option><option>Non-binary</option></select></label>
          <EmployeeAddressFields employee={employee} onAddressChange={(value) => updateOfferField('address', value)} />
        </div>
        <div className="crm-form-section-label">EMPLOYMENT DETAILS</div>
        <div className="crm-form-grid">
          <div className="crm-form-wide crm-employee-id-row">
            {joiningDateField}
            <div className="crm-employee-id-field">
              <label>Employee ID
                <input name="employeeId" value={shownId} maxLength={32} required={!automatic}
                  autoComplete="off" spellCheck={false} aria-invalid={Boolean(idError || assigned)}
                  aria-describedby={idError || assigned ? 'employee-id-format employee-id-error' : 'employee-id-format'}
                  onChange={(event) => {
                    setSubmitError('');
                    setCustomId(event.target.value.trim().toUpperCase());
                  }}
                  placeholder={joiningDate ? 'Assigned when you save' : 'Select a joining date'} />
              </label>
              {automatic && <input type="hidden" name="autoEmployeeId" value="true" />}
              {customId !== null && <button type="button" onClick={() => { setSubmitError(''); setCustomId(null); }}>
                {employee ? 'Reset employee ID' : 'Use automatic ID'}
              </button>}
              {idError && <small role="alert" id="employee-id-error">{idError}</small>}
              {assigned && <small role="alert" id="employee-id-error">
                Number {number} belongs to {assigned.name} ({assigned.employeeId}, {assigned.status}). Choose another number.
              </small>}
              {employee && !idError && !assigned && shownId !== employee.employeeId && <small>This will change the employee’s sign-in ID.</small>}
            </div>
            <div className="crm-employee-id-example" id="employee-id-format">
              <span>Employee ID format</span>
              <code>BL-1001DAYMONTHYEAR</code>
              <small>20 Nov 2026 → BL-100120NOV26</small>
            </div>
          </div>
          <label>
            {employee ? 'Department (optional)' : 'Department'}
            <select required={!employee} value={selectedDepartment} onChange={(event) => {
              setSelectedDepartment(event.target.value);
              updateOfferField('department', departmentValue(event.target.value));
            }}>
              <option value="" disabled={!employee}>{employee ? 'No department' : 'Select department'}</option>
              {departmentOptions.map((department) => (
                <option key={department} value={`department:${department}`}>{department}</option>
              ))}
              <option value="other">Others</option>
            </select>
          </label>
          <input type="hidden" name="department" value={departmentValue(selectedDepartment)} />
          <label>
            Designation
            <select name="designation" required value={selectedDesignation} onChange={(event) => {
              const value = event.target.value;
              setSelectedDesignation(value);
              updateOfferField('designation', value === 'other' ? cleanTitle(customDesignation) : value);
            }}>
              <option value="">Select designation</option>
              {designationOptions.map((name) => <option key={name}>{name}</option>)}
              <option value="other">Others</option>
            </select>
          </label>
          {selectedDepartment === 'other' && (
            <label className="crm-form-wide">Department name
              <input value={customDepartment} maxLength={100} required pattern=".*\S.*" placeholder="Enter a department name"
                onChange={(event) => {
                  setCustomDepartment(event.target.value);
                  updateOfferField('department', event.target.value);
                }} />
            </label>
          )}
          {selectedDesignation === 'other' && (
            <label className="crm-form-wide">Designation name
              <input name="customDesignation" value={customDesignation} required maxLength={100} pattern=".*\S.*"
                placeholder="Enter a designation" onChange={(event) => {
                  setCustomDesignation(event.target.value);
                  updateOfferField('designation', cleanTitle(event.target.value));
                }} />
              <small>Saving this employee adds the designation to the list.</small>
            </label>
          )}
          <label>Employment type<select name="employmentType" defaultValue={employee?.employmentType || 'Full-time'}><option>Full-time</option><option>Part-time</option><option>Contract</option><option>Intern</option></select></label>
          <label>Experience
            <select name="experienceYears" value={experienceYears} onChange={(event) => setExperienceYears(event.target.value)}>
              <option value="" disabled={Boolean(employee?.experience)}>Select experience</option>
              <option value="0">No previous experience</option>
              {Array.from({ length: 20 }, (_, index) => index + 1).map((years) => (
                <option key={years} value={years}>{years} {years === 1 ? 'year' : 'years'}</option>
              ))}
            </select>
          </label>
        </div>
        {Number(experienceYears) > 0 && <>
          <div className="crm-form-section-label">PREVIOUS EMPLOYMENT</div>
          <div className="crm-form-grid">
            <label>Previous employer<input name="previousEmployer" required maxLength={160} defaultValue={employee?.experience?.employer} /></label>
            <label>Previous job title<input name="previousDesignation" required maxLength={100} defaultValue={employee?.experience?.designation} /></label>
            <label>Start date (optional)<input type="date" name="previousStartDate" defaultValue={employee?.experience?.startDate} /></label>
            <label>End date (optional)<input type="date" name="previousEndDate" defaultValue={employee?.experience?.endDate} /></label>
            <PreviousSalarySlipFields employee={employee} />
          </div>
        </>}
        {experienceYears === '0' && employee?.hasPreviousSalarySlip && (
          <p className="crm-private-note">Saving this change removes the previous job details and any saved salary slips.</p>
        )}
        <div className="crm-form-section-label">SALARY & PAY COMPONENTS</div>
        <div className="crm-form-grid crm-pay-grid">
          <label>Monthly basic salary (₹) *<span className="crm-pay-input"><span>₹</span>
            <input name="basicSalary" type="number" min="0" step="0.01" defaultValue={employee?.basicSalary ?? employee?.salary ?? 0}
              onChange={(event) => updateOfferField('monthlySalary', event.target.value)} required />
          </span></label>
          <label>Provident fund (PF) rate (%)<span className="crm-pay-input"><span>%</span>
            <input name="pfRate" type="number" min="0" max="100" step="0.01" defaultValue={employee?.pfRate ?? 0} />
          </span></label>
          <label>ESI rate (%)<span className="crm-pay-input"><span>%</span>
            <input name="esiRate" type="number" min="0" max="100" step="0.01" defaultValue={employee?.esiRate ?? 0} />
          </span></label>
        </div>
        <div className="crm-pay-components-grid">{renderComponents('Monthly allowances (HRA, DA, etc.)', allowances, setAllowances, 'allowanceLabel', 'allowance')}{renderComponents('Fixed monthly deductions', deductions, setDeductions, 'deductionLabel', 'deduction')}</div>
        {sectionHeading(Users, 'RELIGION & CATEGORY')}
        <div className="crm-form-grid crm-form-grid-four"><label>Nationality<select name="nationality" defaultValue={employee?.nationality || 'INDIAN'}><option>INDIAN</option><option>Other</option></select></label><label>Religion<select name="religion" defaultValue={employee?.religion || ''}><option value="">Select</option><option>Hindu</option><option>Muslim</option><option>Christian</option><option>Sikh</option><option>Buddhist</option><option>Jain</option><option>Other</option><option>Prefer not to say</option></select></label><label>Category<select name="category" defaultValue={employee?.category || ''}><option value="">Select</option><option>General</option><option>OBC</option><option>SC</option><option>ST</option><option>EWS</option><option>Other</option><option>Prefer not to say</option></select></label><label>Marital status<select name="maritalStatus" defaultValue={employee?.maritalStatus || ''}><option value="">Select</option><option>Single</option><option>Married</option><option>Divorced</option><option>Widowed</option><option>Other</option><option>Prefer not to say</option></select></label></div>
        {sectionHeading(Landmark, 'BANK ACCOUNT DETAILS')}
        <div className="crm-form-grid crm-form-grid-four crm-bank-grid"><label>Account holder name<input name="bankAccountHolder" defaultValue={employee?.bankAccountHolder || ''} autoComplete="off" /></label><label>Bank name<input name="bankName" defaultValue={employee?.bankName || ''} autoComplete="off" /></label><label>IFSC code<input name="ifscCode" defaultValue={employee?.ifscCode || ''} maxLength={11} pattern="[A-Za-z]{4}0[A-Za-z0-9]{6}" title="Enter a valid 11-character IFSC code." autoComplete="off" /></label><label>Account no.<input name="bankAccountNumber" defaultValue={employee?.bankAccountNumber || ''} maxLength={34} inputMode="numeric" autoComplete="off" /></label><label>PAN no.<input name="panNumber" defaultValue={employee?.panNumber || ''} maxLength={10} pattern="[A-Za-z]{5}[0-9]{4}[A-Za-z]" title="Enter a valid 10-character PAN." autoComplete="off" /></label><label>PF account number<input name="pfAccountNumber" defaultValue={employee?.pfAccountNumber || ''} maxLength={30} autoComplete="off" /></label><label>Universal account number (UAN) (optional)<input name="uan" defaultValue={savedUan} maxLength={12} inputMode="numeric" pattern="[0-9]{12}" title="Enter exactly 12 digits or leave blank." autoComplete="off" /></label></div>
        {sectionHeading(GraduationCap, 'QUALIFICATION')}
        <div className="crm-qualification-table">
          <div className="crm-qualification-head"><span>Qualification</span><span>College/University</span><span>Passing year</span><span>Document</span><span /></div>
          {qualifications.map((row, index) => <div className="crm-qualification-row" key={row.id}>
            <label><span className="crm-qualification-label">Qualification</span><input name="qualificationName" aria-label={`Qualification ${index + 1}`} defaultValue={row.qualification || ''} placeholder="e.g. Bachelor of Technology" /></label>
            <label><span className="crm-qualification-label">College or university</span><input name="qualificationInstitution" aria-label={`College or university ${index + 1}`} defaultValue={row.institution || ''} placeholder="College/University" /></label>
            <label><span className="crm-qualification-label">Passing year</span><select name="qualificationYear" aria-label={`Passing year ${index + 1}`} defaultValue={row.passingYear || ''}><option value="">Select</option>{Array.from({ length: 61 }, (_, year) => new Date().getFullYear() - year).map((year) => <option key={year} value={year}>{year}</option>)}</select></label>
            <div className="crm-qualification-document"><span className="crm-qualification-label">Document</span><input type="hidden" name="qualificationExistingDocument" value={row.documentName || ''} readOnly /><input type="hidden" name="qualificationDocumentName" value={row.documentName || ''} readOnly /><input type="hidden" name="qualificationDocumentPublicId" value={row.documentPublicId || ''} readOnly /><input type="hidden" name="qualificationDocumentFormat" value={row.documentFormat || ''} readOnly /><input type="hidden" name="qualificationDocumentResourceType" value={row.documentResourceType || ''} readOnly /><input className="crm-qualification-file" aria-label={`Qualification document ${index + 1}`} type="file" accept="application/pdf,image/jpeg,image/png,image/webp,image/gif,image/avif" onChange={(event) => uploadQualification(row.id, event.target.files?.[0])} />{row.uploading && <small className="crm-qualification-existing">Uploading securely to Cloudinary…</small>}{row.uploadError && <small className="crm-qualification-existing" role="alert">{row.uploadError}</small>}{row.documentName && !row.uploading && !row.uploadError && <small className="crm-qualification-existing">Saved to Cloudinary: {row.documentName}</small>}</div>
            <button className="crm-qualification-remove" type="button" onClick={() => setQualifications((items) => items.filter((item) => item.id !== row.id))} aria-label={`Remove qualification ${index + 1}`}><X size={15} /></button>
          </div>)}
          <button className="crm-qualification-add" type="button" onClick={() => setQualifications((items) => [...items, { id: Date.now() + items.length }])} aria-label="Add another qualification"><Plus size={21} /></button>
          <p className="crm-qualification-help">PDF and image documents are uploaded privately to Cloudinary when selected.</p>
        </div>
        <div className="crm-form-section-label">EMERGENCY CONTACT</div><div className="crm-form-grid"><label>Contact name<input name="emergencyName" defaultValue={employee?.emergencyName || ''} placeholder="Optional" /></label><label>Contact phone<input name="emergencyPhone" type="tel" defaultValue={employee?.emergencyPhone || ''} placeholder="Optional" /></label></div>
        <div className="crm-form-section-label">ACCOUNT ACCESS</div>
        {employee ? <div className="crm-form-grid"><label className="crm-form-wide">Change password (optional)
          <PasswordInput name="password" minLength="8" autoComplete="new-password" placeholder="Leave blank to keep the current password" className="crm-password-input" />
          <small className="crm-field-help">Use at least 8 characters if changing the password.</small>
        </label></div> : <p className="crm-field-help">A password will be generated automatically and emailed to the employee’s registered work address along with their employee ID.</p>}
        {!employee && <>
          <div className="crm-form-section-label">OFFER LETTER</div>
          <p className="crm-field-help">Review the employee details, then choose the issue date and probation period. Annual CTC is 12 × monthly salary. Creating the account publishes the PDF to the employee portal and queues the email.</p>
          <OfferLetterFields values={offerFields} onFieldChange={updateOfferField} />
        </>}
        <div className="crm-form-actions"><button type="button" className="crm-secondary-button" onClick={onClose} disabled={submitting}>Cancel</button><button className="crm-primary-button" type="submit" disabled={submitting}><UserRoundPlus size={15} /> {submitting ? 'Saving…' : employee ? 'Save details' : 'Create employee'}</button></div>
      </form>
    </section>
  </div>;
}

function ClientPortal({ session, onLogout }) {
  const [section, setSection] = useState('overview');
  const { mobileNav, setMobileNav, drawerRef, drawerTriggerRef } = useWorkspaceDrawer();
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
      setSection('overview');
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
    <aside id="crm-navigation" ref={drawerRef} role={mobileNav ? 'dialog' : undefined} aria-modal={mobileNav || undefined} aria-label="Workspace navigation" className={`crm-sidebar ${mobileNav ? 'crm-sidebar-open' : ''}`}>
      <div className="crm-brand"><Logo href="/" showText={false} size={48} className="crm-brand-logo" /><span className="crm-brand-copy"><strong>Beltus</strong><span className="crm-brand-sub">Client workspace</span></span></div>
      <div className="crm-workspace-label">WORKSPACE<button className="crm-icon-button crm-drawer-close" type="button" aria-label="Close sidebar" onClick={() => setMobileNav(false)}><X size={18} /></button></div>
      <nav className="crm-nav" aria-label="Client portal sections">
        {[{ id: 'overview', label: 'Overview', icon: LayoutDashboard }, { id: 'services', label: 'Services', icon: FileText }, { id: 'settings', label: 'Settings', icon: Settings }].map(({ id, label, icon }) => (
          <WorkspaceNavItem key={id} label={label} icon={icon} active={section === id} onSelect={() => { setSection(id); setMobileNav(false); }} />
        ))}
      </nav>
      <div className="crm-sidebar-bottom"><div className="crm-help-card"><div className="crm-help-icon"><Building2 size={16} /></div><strong>Need help with your account?</strong><p>Contact your Beltus account manager for support with your project.</p></div><div className="crm-user"><ProfileAvatar settings={{ displayName: account.name, avatar: account.profileImage }} fallback={account.email} /><span className="crm-user-detail"><strong>{account.name}</strong><small>{account.email}</small></span><button className="crm-icon-button crm-logout" type="button" onClick={onLogout} aria-label="Log out"><LogOut size={16} /></button></div></div>
    </aside>
    <main className="crm-main" inert={mobileNav}>
      <header className="crm-topbar"><button ref={drawerTriggerRef} className="crm-icon-button crm-menu-button" type="button" onClick={() => setMobileNav((open) => !open)} aria-label="Open navigation" aria-controls="crm-navigation" aria-expanded={mobileNav}><Menu size={19} /></button><WorkspaceBreadcrumb workspace="Client workspace" section={section === 'overview' ? 'Overview' : section === 'services' ? 'Services' : 'Settings'} /><div className="crm-top-actions"><button type="button" className="crm-top-avatar" aria-label="Open profile settings" onClick={() => setSection('settings')}><ProfileAvatar settings={{ displayName: account.name, avatar: account.profileImage }} fallback={account.email} /></button><button className="crm-secondary-button" type="button" onClick={onLogout}><LogOut size={15} /> Log out</button></div></header>
      <div className="crm-content">
        {notice && <div className={`crm-employee-notice ${noticeType === 'error' ? 'crm-blog-error' : ''}`} role={noticeType === 'error' ? 'alert' : 'status'}>{notice}<button type="button" onClick={() => setNotice('')} aria-label="Dismiss notice"><X size={14} /></button></div>}
        {section === 'services' ? <ClientServices /> : section === 'overview' ? <>
          <div className="crm-page-heading"><div><div className="crm-eyebrow">CLIENT WORKSPACE · {account.clientId}</div><h1>Welcome, {account.name.split(/\s+/)[0]}</h1><p>Your account and project details, as saved by your Beltus team.</p></div><span className="crm-contact-status customer"><i />Active account</span></div>
          <section className="crm-panel crm-settings-panel"><div className="crm-settings-title"><div><h2>Account overview</h2><p>These details are linked to your Client Portal login.</p></div></div><div className="crm-profile-grid">{profileFields.map(([label, value]) => <div className="crm-profile-field" key={label}><span>{label}</span><strong>{displayValue(value)}</strong></div>)}</div></section>
          <section className="crm-panel crm-settings-panel"><div className="crm-settings-title"><div><h2>Account notes</h2><p>Information added by your Beltus account manager.</p></div></div><p className="crm-private-note">{displayValue(account.notes)}</p><p className="crm-private-note">For changes to service or account notes, contact your Beltus account manager.</p></section>
        </> : <>
          <div className="crm-page-heading"><div><div className="crm-eyebrow">MAKE YOUR WORKSPACE YOURS</div><h1>Profile settings</h1><p>Update the contact details linked to your client account.</p></div></div>
          <section className="crm-panel crm-settings-panel"><div className="crm-settings-title"><div><h2>Your profile</h2></div></div>
            <div className="crm-photo-editor"><ProfileAvatar settings={{ displayName: account.name, avatar: account.profileImage }} fallback={account.email} large /><div><strong>Profile photo</strong><p>Choose a photo to personalize your workspace.</p><label className="crm-secondary-button crm-upload-button">Upload photo<input type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/avif" onChange={uploadPhoto} /></label>{account.profileImage && <button className="crm-remove-photo" type="button" onClick={removePhoto}>Remove photo</button>}</div></div>
            <form className="crm-settings-form" onSubmit={saveSettings}><label>Contact name<input name="name" required minLength="2" maxLength="160" value={account.name} onChange={(event) => setAccount((current) => ({ ...current, name: event.target.value }))} /></label><label>Company<input name="company" required maxLength="160" value={account.company || ''} onChange={(event) => setAccount((current) => ({ ...current, company: event.target.value }))} /></label><label>Account email<input value={account.email} readOnly /><small>Contact your account manager if your sign-in email needs to change.</small></label><label>Phone number<input name="phone" type="tel" maxLength="40" value={account.phone || ''} onChange={(event) => setAccount((current) => ({ ...current, phone: event.target.value }))} /></label><div className="crm-form-actions"><button className="crm-primary-button" type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save profile'}</button></div></form>
          </section>
        </>}
      </div>
    </main>
    {mobileNav && <button className="crm-mobile-scrim" tabIndex={-1} aria-label="Close navigation" onClick={() => setMobileNav(false)} />}
  </div>;
}

function ClientServices() {
  const [quotes, setQuotes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [openQuote, setOpenQuote] = useState(null);
  const [busyQuote, setBusyQuote] = useState('');
  useEffect(() => {
    if (busyQuote) return;
    const controller = new AbortController();
    const { signal } = controller;
    let refreshing = false;
    const refresh = async () => {
      if (refreshing || document.hidden) return;
      refreshing = true;
      try {
        const result = await apiRequest('/quotes/portal', { cache: 'no-store', signal });
        if (!signal.aborted) setQuotes(result.quotes || []);
      } catch (loadError) {
        if (!signal.aborted) setError(loadError.message || 'Could not load your quotes.');
      } finally {
        refreshing = false;
        if (!signal.aborted) setLoading(false);
      }
    };
    void refresh();
    const timer = window.setInterval(refresh, 15000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [busyQuote]);
  const serviceLabel = (quote) => {
    if (quote.status === 'Accepted') return `Purchased ${dateLabel(quote.acceptedAt || quote.updatedAt)}`;
    if (quote.status === 'Invoiced') return `Invoiced ${dateLabel(quote.invoiceIssuedAt)}`;
    return `Quote sent ${dateLabel(quote.emailSentAt || quote.updatedAt)}`;
  };
  const serviceQuotes = quotes.filter((quote) => quote.status === 'Sent' || hasInvoice(quote));
  const openPdf = async (quote, download = false, documentType = 'quote') => {
    setBusyQuote(quote._id); setError('');
    try {
      await openQuotePdf(quote, { clientPortal: true, download });
    } catch (pdfError) { setError(pdfError.message || `Could not open this ${documentType} PDF.`); }
    finally { setBusyQuote(''); }
  };
  const respondToQuote = async (quote, status) => {
    if (status === 'Declined' && !window.confirm(`Decline quote ${quote.quoteNumber}?`)) return;
    setBusyQuote(quote._id); setError(''); setNotice('');
    try {
      const result = await apiRequest(`/quotes/portal/${quote._id}/decision`, { method: 'POST', body: JSON.stringify({ decision: status }) });
      setQuotes((current) => current.map((item) => item._id === quote._id ? result.quote : item));
      if (status === 'Accepted') {
        setNotice(`Quote accepted. Invoice ${result.quote.invoiceNumber} is ready${result.invoiceEmailSent ? ' and has been emailed to you.' : '.'}`);
        if (result.invoiceEmailMessage) setError(result.invoiceEmailMessage);
      } else setNotice(`Quote ${quote.quoteNumber} declined.`);
    } catch (responseError) { setError(responseError.message || `Could not ${status.toLowerCase()} this quote.`); }
    finally { setBusyQuote(''); }
  };
  const resendInvoice = async (quote) => {
    setBusyQuote(quote._id); setError(''); setNotice('');
    try {
      const { invoiceEmailSentAt } = await apiRequest(`/quotes/portal/${quote._id}/invoice/resend`, { method: 'POST' });
      setQuotes((current) => current.map((item) => item._id === quote._id ? { ...item, invoiceEmailSentAt } : item));
      setNotice(`Invoice ${quote.invoiceNumber} was emailed to your registered email address.`);
    } catch (emailError) { setError(emailError.message || 'Could not resend the invoice email.'); }
    finally { setBusyQuote(''); }
  };
  const moneyLabel = (amount) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(Number(amount) || 0);
  const dateLabel = (value) => value ? new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(value)) : '—';
  const quoteDetails = (quote) => <div className="crm-service-quote-details"><p>{quote.description || 'No additional description.'}</p><div className="crm-table-wrap" role="region" tabIndex={0} aria-label="Quote line items"><table className="crm-table"><thead><tr><th>SERVICE</th><th>QTY</th><th>RATE</th><th>AMOUNT</th></tr></thead><tbody>{quote.items.map((item) => <tr key={item._id}><td><strong>{item.packageName || item.title}</strong><small>{item.description}</small></td><td data-label="Quantity">{item.quantity}</td><td data-label="Rate">{moneyLabel(item.rate)}</td><td data-label="Amount">{moneyLabel(item.amount)}</td></tr>)}</tbody></table></div><div className="crm-service-total"><span>Subtotal</span><strong>{moneyLabel(quote.subtotal)}</strong><span>Discount</span><strong>− {moneyLabel(quote.discountTotal)}</strong><span>Tax ({quote.taxRate}%)</span><strong>{moneyLabel(quote.taxTotal)}</strong><b>Total due</b><b>{moneyLabel(quote.total)}</b></div>{quote.terms && <div className="crm-service-terms"><strong>Payment terms & conditions</strong><p>{quote.terms}</p></div>}</div>;
  return <>
    <div className="crm-page-heading"><div><div className="crm-eyebrow">YOUR BELTUS SERVICES</div><h1>Services & quotes</h1><p>Review your services, respond to quotes and download invoices.</p></div></div>
    {error && <div className="crm-employee-notice crm-blog-error" role="alert">{error}</div>}
    {notice && <div className="crm-employee-notice" role="status">{notice}</div>}
    <section className="crm-panel crm-client-services-panel"><div className="crm-list-toolbar"><div><h2>Packages & services <span className="crm-count-pill">{serviceQuotes.reduce((count, quote) => count + quote.items.length, 0)}</span></h2><p>Packages in quotes sent by Beltus appear here. Accepted quotes are marked as purchased.</p></div></div>
      {loading ? <p className="crm-empty">Loading your services…</p> : serviceQuotes.length ? <div className="crm-purchased-services">{serviceQuotes.flatMap((quote) => quote.items.map((item) => <article className="crm-purchased-service" key={`${quote._id}-${item._id}`}><span className="crm-service-icon">{quote.status === 'Accepted' ? <Check size={17} /> : <FileText size={17} />}</span><div><strong>{item.packageName || item.title}</strong><p>{quote.title} · {serviceLabel(quote)}</p></div><strong>{moneyLabel(item.amount)}</strong></article>))}</div> : <div className="crm-empty-state"><strong>No packages or services yet</strong><p>Packages will appear here when Beltus sends a quote to your account.</p></div>}
    </section>
    <section className="crm-panel crm-client-services-panel"><div className="crm-list-toolbar"><div><h2>Quotes & invoices <span className="crm-count-pill">{quotes.length}</span></h2><p>Invoices appear here when Beltus issues them or a quote is accepted.</p></div></div>
      {loading ? <p className="crm-empty">Loading quotes…</p> : quotes.length ? <div className="crm-service-quotes">
        {quotes.map((quote) => <article className="crm-service-quote" key={quote._id}>
          <div className="crm-service-quote-head">
            <div>
              <span className={`crm-service-status status-${quote.status.toLowerCase()}`}>{quote.status}</span>
              <h3>{quote.title}</h3>
              <p>{quote.quoteNumber}{!hasInvoice(quote) && ` · Valid until ${dateLabel(quote.validUntil)}`}</p>
              {hasInvoice(quote) && quote.invoiceNumber && <p>Invoice {quote.invoiceNumber} · Issued {dateLabel(quote.invoiceIssuedAt || quote.acceptedAt)}{quote.invoiceEmailSentAt ? ' · Emailed' : ''}</p>}
            </div>
            <strong>{moneyLabel(quote.total)}</strong>
          </div>
          <div className="crm-service-quote-actions">
            <button className="crm-secondary-button" type="button" onClick={() => setOpenQuote((current) => current === quote._id ? null : quote._id)}><Eye size={15} /> {openQuote === quote._id ? 'Hide details' : 'View details'}</button>
            {hasInvoice(quote) ? <>
              <button className="crm-secondary-button" type="button" disabled={busyQuote === quote._id} onClick={() => openPdf(quote, false, 'invoice')}><FileText size={15} /> View invoice PDF</button>
              <button className="crm-primary-button" type="button" disabled={busyQuote === quote._id} onClick={() => openPdf(quote, true, 'invoice')}><ArrowDownToLine size={15} /> Download invoice</button>
              {!quote.invoiceEmailSentAt && <button className="crm-secondary-button" type="button" disabled={busyQuote === quote._id} onClick={() => void resendInvoice(quote)}><Mail size={15} /> Email invoice</button>}
            </> : <>
              <button className="crm-secondary-button" type="button" disabled={busyQuote === quote._id} onClick={() => openPdf(quote)}><FileText size={15} /> View quote PDF</button>
              <button className="crm-secondary-button" type="button" disabled={busyQuote === quote._id} onClick={() => openPdf(quote, true)}><ArrowDownToLine size={15} /> Download quote</button>
              {quote.status === 'Sent' && <>
                <button className="crm-primary-button" type="button" disabled={busyQuote === quote._id} onClick={() => void respondToQuote(quote, 'Accepted')}><Check size={15} /> Accept quote</button>
                <button className="crm-secondary-button" type="button" disabled={busyQuote === quote._id} onClick={() => void respondToQuote(quote, 'Declined')}><X size={15} /> Decline</button>
              </>}
            </>}
          </div>
          {openQuote === quote._id && quoteDetails(quote)}
        </article>)}
      </div> : <div className="crm-empty-state"><strong>No quotes have been shared</strong><p>Quotes sent to your registered email will also appear here.</p></div>}
    </section>
  </>;
}

function EmployeeOverview({ employee, session, settings, onOpenSettings }) {
  const profileName = settings.displayName || session.name;
  const qualifications = employee.qualifications || [];
  const displayValue = (value) => value !== undefined && value !== null && String(value).trim() ? String(value) : 'Not provided';
  const componentSummary = (items) => items?.length ? items.map((item) => `${item.label}: ${money(Number(item.amount) || 0)}`).join(', ') : 'None';
  const profileSections = [
    ['Personal details', 'Your personal and contact information', [
      ['Full legal name', session.name],
      ...(profileName !== session.name ? [['Profile name', profileName]] : []),
      ['Work email', session.email], ['Phone number', settings.phone],
      ['Date of birth', employee.dob], ['Gender', employee.gender], ['Current address', employee.address],
      ['Permanent address', employee.permanentAddress],
      ['Nationality', employee.nationality], ['Religion', employee.religion], ['Category', employee.category], ['Marital status', employee.maritalStatus],
    ]],
    ['Employment details', 'Your role and work information', [
      ['Employee ID', session.employeeId], ['Department', employee.department], ['Designation', employee.designation],
      ['Joining date', employee.joiningDate], ['Employment type', employee.employmentType],
      ...experienceRows(employee.experience),
    ], <PreviousSalarySlipLinks key="previous-salary-slips" slipIds={employee.previousSalarySlipIds} />],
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
  const renderProfileSection = ([title, caption, rows, actions]) => <section className="crm-panel crm-pipeline-panel" key={title}><PanelHeading title={title} caption={caption} /><div className="crm-profile-grid">{rows.map(([label, value]) => <div className="crm-profile-field" key={label}><span>{label}</span><strong>{displayValue(value)}</strong></div>)}</div>{actions && <div className="crm-form-actions">{actions}</div>}</section>;
  return <>
    <div className="crm-page-heading"><div><div className="crm-eyebrow">EMPLOYEE WORKSPACE · {session.employeeId}</div><h1>Welcome, {profileName.split(/\s+/)[0]}</h1><p>Your personal employee overview and account details.</p></div><button className="crm-primary-button" onClick={onOpenSettings} type="button"><Settings size={16} /> Profile settings</button></div>
    <div className="crm-stats-grid crm-employee-stats-grid">
      <StatCard title="Employee ID" value={session.employeeId} hint="Your sign-in ID" icon={UserRoundPlus} tone="peach" trend="Use your email or employee ID to sign in" />
      <StatCard title="Department" value={employee.department || 'Not assigned'} hint="Your team" icon={Building2} tone="lavender" trend="Your department" />
      <StatCard title="Job title" value={displayValue(settings.jobTitle)} hint="Your workspace profile" icon={BriefcaseBusiness} tone="peach" trend="Edit in profile settings" />
      <StatCard title="Start date" value={employee.joiningDate || '—'} hint="Joining date" icon={CalendarDays} tone="mint" trend={employee.employmentType || 'Employment type not set'} />
      <StatCard title="Monthly basic pay" value={employee.basicSalary !== undefined ? money(Number(employee.basicSalary) || 0) : '—'} hint="From your employee record" icon={CircleDollarSign} tone="sky" trend="Contact your admin about payroll details" />
    </div>
    <div className="crm-overview-grid">
      <MyOfferLetter key={session.employeeId} employeeId={session.employeeId} />
      {profileSections.map(renderProfileSection)}
      <section className="crm-panel crm-tasks-panel"><PanelHeading title="Qualifications" caption="Education and uploaded documents" /><div className="crm-task-list">{qualifications.length ? qualifications.map((item, index) => <div className="crm-task-row" key={`${item.qualification}-${index}`}><div className="crm-task-info"><strong>{displayValue(item.qualification)}</strong><span>{[item.institution, item.passingYear].filter(Boolean).join(' · ') || 'Details not provided'}</span></div><span className="crm-task-date"><GraduationCap size={14} />{item.documentName || 'No document'}</span></div>) : <p className="crm-empty">No qualifications have been added to your profile yet.</p>}</div></section>
    </div>
  </>;
}

function EmployeeProfile({ employee, onClose }) {
  const maskTail = (value) => value ? `•••• ${String(value).slice(-4)}` : 'Not provided';
  const maskPan = (value) => value ? `${String(value).slice(0, 2)}••••${String(value).slice(-3)}` : 'Not provided';
  const fields = [['Work email', employee.email], ['Phone', employee.phone], ['Date of birth', employee.dob || 'Not provided'], ['Gender', employee.gender], ['Department', employee.department], ['Designation', employee.designation], ['Joining date', employee.joiningDate], ['Employment type', employee.employmentType], ...experienceRows(employee.experience), ['Monthly basic salary', money(Number(employee.basicSalary ?? employee.salary) || 0)], ['PF rate', `${employee.pfRate ?? 0}%`], ['ESI rate', `${employee.esiRate ?? 0}%`], ['Monthly allowances', employee.allowances?.length ? employee.allowances.map((item) => `${item.label}: ${money(item.amount)}`).join(', ') : 'None'], ['Fixed monthly deductions', employee.deductions?.length ? employee.deductions.map((item) => `${item.label}: ${money(item.amount)}`).join(', ') : 'None'], ['Nationality', employee.nationality || 'Not provided'], ['Religion', employee.religion || 'Not provided'], ['Category', employee.category || 'Not provided'], ['Marital status', employee.maritalStatus || 'Not provided'], ['Account holder name', employee.bankAccountHolder || 'Not provided'], ['Bank name', employee.bankName || 'Not provided'], ['IFSC code', employee.ifscCode || 'Not provided'], ['Account no.', maskTail(employee.bankAccountNumber)], ['PAN no.', maskPan(employee.panNumber)], ['PF account number', maskTail(employee.pfAccountNumber)], ['UAN', maskTail(employee.uan)], ['Qualifications', employee.qualifications?.length ? employee.qualifications.map((item) => [item.qualification, item.institution, item.passingYear, item.documentName].filter(Boolean).join(' · ')).join('; ') : 'Not provided'], ['Current address', employee.address || 'Not provided'], ['Permanent address', employee.permanentAddress || 'Not provided'], ['Emergency contact', employee.emergencyName || 'Not provided'], ['Emergency phone', employee.emergencyPhone || 'Not provided']];
  return <div className="crm-modal-backdrop" role="presentation"><section className="crm-modal crm-profile-modal" role="dialog" aria-modal="true" aria-labelledby="employee-profile-title"><div className="crm-modal-heading"><div><div className="crm-eyebrow">EMPLOYEE PROFILE · {employee.employeeId}</div><h2 id="employee-profile-title">{employee.name}</h2><p>{employee.designation} · {employee.department}</p></div><button className="crm-icon-button" type="button" onClick={onClose} aria-label="Close profile"><X size={18} /></button></div><div className="crm-profile-grid">{fields.map(([label, value]) => <div className="crm-profile-field" key={label}><span>{label}</span><strong>{value}</strong></div>)}</div><p className="crm-private-note">Bank and statutory identifiers are masked in this view. Employee profiles are stored in MongoDB.</p><div className="crm-profile-access"><span>Account email</span><strong>{employee.email}</strong><small>Password is securely hashed and cannot be viewed or recovered.</small></div><div className="crm-form-actions"><PreviousSalarySlipLinks slipIds={employee.previousSalarySlipIds} employeeId={employee.id} /><button type="button" className="crm-secondary-button" onClick={onClose}>Close profile</button></div></section></div>;
}
