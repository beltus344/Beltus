'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import Image from 'next/image';
import Logo from '@/components/ui/Logo';
import BeltusLoading from '@/components/ui/BeltusLoading';
import {
  Activity, BriefcaseBusiness, Building2, CalendarDays, GraduationCap, Landmark,
  Cake, Check, ChevronDown, CircleDollarSign, ClipboardList, LayoutDashboard,
  ArrowDownToLine, Eye, FileText, LogOut, Mail, Menu, Plus, Search, Settings, ShieldCheck, Trash2, Users, UserRoundPlus, WalletCards, X,
} from 'lucide-react';
import { connectLocalWorkspace, workspaceStorageKey } from '@/lib/local-workspace';
import { clearPortalSession, getPortalSession } from '@/lib/portalAuth';
import { apiRequest } from '@/lib/api/client';
import { hasInvoice, openQuotePdf } from '@/lib/api/quote-pdf';
import EmployeeDirectory, { employeeDirectoryPath, employeeProfilePath, matchesEmployee } from './EmployeeDirectory';
import EmployeeProfilePage from './EmployeeProfilePage';
import DirectoryPhoto from './DirectoryPhoto';
import ClientDirectory, { clientDirectoryPath, clientProfilePath, matchesClient } from './ClientDirectory';
import ClientProfilePage from './ClientProfilePage';
import directory from './AccountDirectory.module.css';
import EmployeeBirthDateField from '@/components/portal/EmployeeBirthDateField';
import PasswordInput from '@/components/ui/PasswordInput';
import BlogManagement from '@/components/portal/BlogManagement';
import PackageCatalog from '@/components/portal/PackageCatalog';
import ClientForm, { clientRequestBody, clientInvitationNotice } from '@/components/portal/ClientForm';
import QuoteManagement from '@/components/portal/QuoteManagement';
import QuoteItems from './QuoteItems';
import ProjectManagement from '@/components/portal/ProjectManagement';
import { PayrollWorkspace, MySalary } from '@/components/portal/EmployeePayments';
import { MyOfferLetter, OfferLetterFields, OfferLetterModal, readOfferLetter } from '@/components/portal/EmployeeOfferLetter';
import { updateOfferLetterField } from '@/lib/employee-offer.mjs';
import { employeeDate, experienceRows } from '@/lib/employee-profile.mjs';
import { cleanTitle, employeeDesignations } from '@/backend/src/config/page-access.mjs';
import { employeeIdError, employeeSequence, formatEmployeeId } from '@/backend/src/config/employee-id.mjs';
import { employeeEmailSuggestion } from '@/backend/src/config/employee-email.mjs';
import EmployeeAttendance from '@/components/portal/EmployeeAttendance';
import AttendanceManagement from '@/components/portal/AttendanceManagement';
import VisitorAnalytics from '@/components/portal/VisitorAnalytics';
import AccessPermission from './AccessPermission';
import useSharedLists from './useSharedLists';
import AdminOverview from './AdminOverview';
import overview from './EmployeeOverview.module.css';
import PortalAlert, { usePortalConfirm } from './PortalAlert';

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
function employmentOptions(names, current) {
  const options = new Map();
  for (const value of names) {
    const name = cleanTitle(value);
    if (name && !options.has(name.toLowerCase())) options.set(name.toLowerCase(), name);
  }
  if (current) options.set(current.toLowerCase(), current);
  return Array.from(options.values());
}

const accessPath = employeeDirectoryPath + '/access-permission';
const sections = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'admin-overview', label: 'Admin overview', icon: LayoutDashboard },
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

function WorkspaceNavItem({ label, icon: Icon, active, count, level, onSelect }) {
  const accessLabel = level && (level === 'manage' ? 'Manage access' : 'View access');
  return (
    <button type="button" title={accessLabel} className={`crm-nav-item${active ? ' active' : ''}`} aria-current={active ? 'page' : undefined} onClick={onSelect}>
      <Icon size={17} aria-hidden="true" />
      <span className="crm-nav-label">{label}</span>
      {level === 'manage' && <ShieldCheck size={14} color="#17634e" aria-hidden="true" />}
      {level === 'view' && <Eye size={14} aria-hidden="true" />}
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
  const photo = form.get('profileImage');
  if (form.has('removeProfileImage')) payload.removeProfileImage = true;
  if (!slips.length && !photo?.name) return JSON.stringify(payload);
  const body = new FormData();
  body.append('profile', JSON.stringify(payload));
  if (photo?.name) body.append('profileImage', photo);
  for (const slip of slips) body.append('previousSalarySlip', slip);
  return body;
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
  const [clientListLoading, setClientListLoading] = useState(true);
  const [clientListError, setClientListError] = useState('');
  const [clientFilters, setClientFilters] = useState({});
  const clientRequest = useRef(null);
  const [projects, setProjects] = useState(null);
  const [overviewTarget, setOverviewTarget] = useState(null);
  const [workspaceSection, setSection] = useState(initialSection);
  const pathname = usePathname();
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
  const isWorkspaceAdmin = session?.role === 'admin' && !session.quoteClientAdmin;
  const pages = useMemo(() => session?.role === 'employee' ? session.pageAccess || {} : {}, [session]);
  const adminOverviewAccess = pages['admin-overview'];
  const canView = (id) => isWorkspaceAdmin || Boolean(pages[id]);
  const canManage = (id) => isWorkspaceAdmin || pages[id] === 'manage';
  const canBrowseEmployees = canView('employees');
  const canManageClients = session?.role === 'admin' || canManage('clients');
  const fullClients = canManageClients || Boolean(pages.clients);
  const canBrowseClients = canManageClients || session?.role === 'employee';
  const permissionsOpen = isWorkspaceAdmin && pathname === accessPath;
  const inEmployees = canBrowseEmployees && pathname !== accessPath && (pathname === employeeDirectoryPath || pathname.startsWith(employeeDirectoryPath + '/'));
  const inClients = canBrowseClients && (pathname === clientDirectoryPath || pathname.startsWith(clientDirectoryPath + '/'));
  const directoryPath = inEmployees ? employeeDirectoryPath : inClients ? clientDirectoryPath : '';
  const section = permissionsOpen ? 'access-permission' : inEmployees ? 'employees' : inClients ? 'clients' : workspaceSection;
  const profileId = directoryPath ? pathname.slice(directoryPath.length + 1) : '';
  const selectedClient = inClients && profileId ? clients.find((client) => client.id === profileId) : null;
  const directoryScroll = useRef(null);
  const [workspaceError, setWorkspaceError] = useState('');
  const sharedLists = useSharedLists({
    access: isWorkspaceAdmin ? 'admin' : [pages.contacts && 'contacts', pages.tasks && 'tasks'].filter(Boolean).join(','),
    admin: isWorkspaceAdmin, data, setData, setWorkspaceError,
  });
  const { contacts, tasks } = sharedLists;
  const [adminSummary, setAdminSummary] = useState(null);
  const [showTaskForm, setShowTaskForm] = useState(false);
  const [showEmployeeForm, setShowEmployeeForm] = useState(false);
  const [offerEmployee, setOfferEmployee] = useState(null);
  const [showClientForm, setShowClientForm] = useState(false);
  const [confirmAction, confirmation] = usePortalConfirm();
  const [editingClient, setEditingClient] = useState(null);
  const selectedEmployee = inEmployees && profileId ? data.employees.find((item) => item.id === profileId) : null;
  const [editingEmployee, setEditingEmployee] = useState(null);
  const [employeeFilters, setEmployeeFilters] = useState({});
  const [feedback, setFeedback] = useState(null);
  const notify = (message, tone = 'success', title) => setFeedback({ message, tone, title });
  const { mobileNav, setMobileNav, drawerRef, drawerTriggerRef } = useWorkspaceDrawer();
  const [ready, setReady] = useState(false);
  const contentRef = useRef(null);
  const workspaceConnection = useRef(null);
  const savedWorkspace = useRef(null);
  const employeeRequest = useRef(null);
  const [employeeListLoading, setEmployeeListLoading] = useState(true);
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
    if (!ready || section !== 'employees' || !canBrowseEmployees) return;
    void refreshEmployees();
    window.addEventListener('focus', refreshEmployees);
    return () => {
      window.removeEventListener('focus', refreshEmployees);
      employeeRequest.current?.abort();
    };
  }, [ready, section, canBrowseEmployees, pages.employees, refreshEmployees]);

  useEffect(() => {
    if (!canBrowseEmployees || section !== 'employees' || !hasPendingEmployeeInvitation) return;
    const timer = setInterval(() => {
      if (!employeeRequest.current) void refreshEmployees();
    }, 4000);
    return () => clearInterval(timer);
  }, [canBrowseEmployees, section, hasPendingEmployeeInvitation, refreshEmployees]);

  const applySavedWorkspace = useCallback((raw, problem = '') => {
    try {
      const { contacts, leads, tasks, settings } = raw ? JSON.parse(raw) : initialData;
      if (![contacts, leads, tasks].every(Array.isArray) || !settings || typeof settings !== 'object') return;
      savedWorkspace.current = raw;
      setWorkspaceError(problem);
      setData((current) => {
        const { employees, ...localData } = current;
        const restored = { contacts, leads, tasks, settings };
        return JSON.stringify(localData) === JSON.stringify(restored) ? current : { ...restored, employees };
      });
    } catch { /* Ignore malformed browser storage. */ }
  }, []);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    let onStorage;
    (async () => {
      try {
        const user = await getPortalSession();
        if (!active) return;
        const admin = user.role === 'admin' && !user.quoteClientAdmin;
        const path = window.location.pathname;
        if ((!admin && path.startsWith(employeeDirectoryPath) && (path === accessPath || !user.pageAccess?.employees))
          || (user.role === 'client' && path.startsWith(clientDirectoryPath))
          || (path === '/employee-payments' && !admin && !user.pageAccess?.payroll)) {
          setSection('overview');
          window.history.replaceState(null, '', '/portal');
        }
        setSession(user);
        if (user.role === 'client') {
          setReady(true);
          return;
        }
        if (user.quoteClientAdmin) setSection('quotes');
        if (user.role === 'employee') setEmployeeProfile(user.employeeProfile || {});
        try {
          const projectResult = await apiRequest('/projects', { cache: 'no-store', signal: controller.signal });
          if (active) setProjects(projectResult.projects || []);
        } catch { /* Keep projects unavailable so the overview can offer a retry. */ }
        if (!active) return;

        // Read the latest directory just before subscribing to changes in other tabs.
        let saved = null;
        const storageKey = workspaceStorageKey(user);
        workspaceConnection.current = await connectLocalWorkspace(user, applySavedWorkspace, controller.signal);
        if (!active) return;
        try {
          const raw = workspaceConnection.current ? workspaceConnection.current.initialValue : window.localStorage.getItem(storageKey);
          savedWorkspace.current = raw;
          saved = JSON.parse(raw || 'null');
        } catch { /* Keep the starter CRM data if local data is unreadable. */ }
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
              avatar: user.profileImage || (user.role === 'employee' ? '' : saved?.settings?.avatar || ''),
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
          if (event.storageArea === window.localStorage && event.key === storageKey && !workspaceConnection.current) {
            applySavedWorkspace(window.localStorage.getItem(storageKey));
          }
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
  }, [router, applySavedWorkspace]);

  useEffect(() => {
    if (!ready || session.role === 'client') return;
    const { employees: _employees, ...localData } = data;
    const snapshot = JSON.stringify(localData);
    if (snapshot === savedWorkspace.current) return;
    try {
      if (workspaceConnection.current) workspaceConnection.current.save(snapshot);
      else {
        const key = workspaceStorageKey(session);
        const latest = window.localStorage.getItem(key);
        // An old tab must not write a deleted contact back into the directory.
        if (latest !== savedWorkspace.current) {
          applySavedWorkspace(latest, 'Another tab updated this workspace. Check the latest list and try your change again.');
          return;
        }
        window.localStorage.setItem(key, snapshot);
      }
      savedWorkspace.current = snapshot;
      setWorkspaceError('');
    } catch {
      if (savedWorkspace.current) applySavedWorkspace(savedWorkspace.current);
      setWorkspaceError('Changes could not be saved. Allow storage in this browser and try again.');
    }
  }, [data, ready, session, applySavedWorkspace]);

  useEffect(() => {
    const saved = directoryScroll.current;
    const restore = !profileId && saved?.section === section;
    if (!profileId && !restore) directoryScroll.current = null;
    contentRef.current?.scrollTo({ top: restore ? saved.top : 0, behavior: 'auto' });
  }, [section, profileId]);

  useEffect(() => {
    // Native history navigation keeps this workspace mounted, including its original title.
    if (pathname === accessPath) document.title = 'Access Permission | Beltus';
    else if (inClients) document.title = profileId ? 'Client profile | Beltus' : 'Clients | Beltus';
    else if (inEmployees) document.title = profileId ? 'Employee profile | Beltus' : 'Employees | Beltus';
    else if (pathname === '/portal') document.title = 'Beltus Access Portal';
  }, [inClients, inEmployees, pathname, profileId]);

  useEffect(() => {
    if (!showEmployeeForm && !offerEmployee && !showClientForm) return;
    function closeAccountDialogs() {
      setShowEmployeeForm(false);
      setEditingEmployee(null);
      setOfferEmployee(null);
      setShowClientForm(false);
      setEditingClient(null);
    }
    window.addEventListener('popstate', closeAccountDialogs);
    return () => window.removeEventListener('popstate', closeAccountDialogs);
  }, [showEmployeeForm, offerEmployee, showClientForm]);

  const refreshClients = useCallback(async () => {
    clientRequest.current?.abort();
    const controller = new AbortController();
    clientRequest.current = controller;
    setClientListLoading(true);
    setClientListError('');
    try {
      const result = await apiRequest(fullClients ? '/clients' : '/quotes/clients', {
        cache: 'no-store', signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      const rows = result.clients || [];
      setClients(fullClients ? rows : rows.map((row) => ({ ...row, status: 'Active' })));
    } catch (error) {
      if (!controller.signal.aborted) setClientListError(error.message || 'Could not load client accounts.');
    } finally {
      if (clientRequest.current === controller) {
        clientRequest.current = null;
        setClientListLoading(false);
      }
    }
  }, [fullClients]);

  useEffect(() => {
    if (!ready || section !== 'clients' || !canBrowseClients) return;
    void refreshClients();
    window.addEventListener('focus', refreshClients);
    return () => {
      window.removeEventListener('focus', refreshClients);
      clientRequest.current?.abort();
    };
  }, [ready, section, canBrowseClients, pages.clients, refreshClients]);

  const hasPendingClientEmail = clients.some(({ invitationStatus }) => invitationInProgress(invitationStatus));
  useEffect(() => {
    if (section !== 'clients' || !canManageClients || !hasPendingClientEmail) return;
    const timer = setInterval(() => {
      if (!clientRequest.current && document.visibilityState === 'visible') void refreshClients();
    }, 5000);
    return () => clearInterval(timer);
  }, [section, canManageClients, hasPendingClientEmail, refreshClients]);

  function updateClientRows(change) {
    setClients(change);
    if (clientRequest.current) void refreshClients();
  }

  const rememberClient = (client) => {
    setClientFilters({});
    if (canManageClients) updateClientRows((current) => [client, ...current.filter(({ id }) => id !== client.id)]);
    else if (section === 'clients') void refreshClients();
  };

  // Access is resolved by the API on every request. Poll just the small grant
  // document so open employee tabs pick up changes without a new login.
  useEffect(() => {
    if (!ready || session?.role !== 'employee') return;
    const controller = new AbortController();
    const { signal } = controller;
    let running = false;
    async function sync() {
      if (running || document.hidden) return;
      running = true;
      try {
        const result = await apiRequest('/page-access/me', { signal, cache: 'no-store' });
        if (signal.aborted || !result.pages) return;
        const old = session.pageAccess || {};
        const next = result.pages;
        if (JSON.stringify(old) === JSON.stringify(next) && result.designation === session.employeeProfile?.designation) return;
        setSession((prev) => ({ ...prev, pageAccess: next, employeeProfile: { ...prev.employeeProfile, designation: result.designation } }));
        setEmployeeProfile((prev) => ({ ...prev, designation: result.designation }));
        if (old.employees !== next.employees) {
          employeeRequest.current?.abort();
          setData((prev) => ({ ...prev, employees: [] }));
          setShowEmployeeForm(false); setEditingEmployee(null); setOfferEmployee(null);
        }
        if (old.clients !== next.clients) {
          clientRequest.current?.abort();
          setClients([]); setShowClientForm(false); setEditingClient(null);
        }
        if (old.leads !== next.leads || result.designation !== session.employeeProfile?.designation) { setProjects(null); setOverviewTarget(null); }
        if (next.contacts !== 'manage') setShowAdd(false);
        if (next.tasks !== 'manage') setShowTaskForm(false);
        if (old.payroll !== next.payroll) setPayrollAccess(null);
        if (!next['admin-overview']) setAdminSummary(null);
        if ((old[section] && !next[section] && !['packages', 'clients', 'quotes', 'leads'].includes(section))
          || (inEmployees && !next.employees)) {
          setSection('overview');
          window.history.replaceState(null, '', '/portal');
        }
      } catch (error) {
        if (!signal.aborted && error.status === 401) router.replace('/login');
      } finally { running = false; }
    }
    const interval = window.setInterval(sync, 6000);
    window.addEventListener('focus', sync);
    document.addEventListener('visibilitychange', sync);
    return () => {
      controller.abort(); window.clearInterval(interval);
      window.removeEventListener('focus', sync);
      document.removeEventListener('visibilitychange', sync);
    };
  }, [ready, session, section, inEmployees, router]);

  useEffect(() => {
    if (!ready || section !== 'payroll' || !(isWorkspaceAdmin || pages.payroll)) return;
    const controller = new AbortController();
    const { signal } = controller;
    apiRequest('/payroll/access', { cache: 'no-store', signal })
      .then((access) => { if (!signal.aborted) setPayrollAccess(access); })
      .catch(() => { if (!signal.aborted) setPayrollAccess({ unavailable: true }); });
    return () => controller.abort();
  }, [ready, section, isWorkspaceAdmin, pages.payroll]);

  useEffect(() => {
    if (section !== 'admin-overview' || !adminOverviewAccess) return;
    const controller = new AbortController();
    const { signal } = controller;
    apiRequest('/page-access/overview', { cache: 'no-store', signal })
      .then((result) => { if (!signal.aborted) setAdminSummary(result); })
      .catch(() => { if (!signal.aborted) setAdminSummary({ unavailable: true }); });
    return () => { controller.abort(); setAdminSummary(null); };
  }, [section, adminOverviewAccess]);

  const filteredContacts = useMemo(() => contacts.filter((person) => `${person.name} ${person.company} ${person.email} ${person.status}`.toLowerCase().includes(query.toLowerCase())), [contacts, query]);
  const retryProjects = async () => {
    try {
      const result = await apiRequest('/projects', { cache: 'no-store' });
      setProjects(result.projects || []);
    } catch {
      notify('Could not load projects. Please try again.', 'error');
    }
  };
  const restoreSamples = async () => {
    if (await confirmAction({
      tone: 'warning', title: 'Restore sample data?', actionLabel: 'Restore data',
      message: 'This replaces the contacts, follow-ups and profile preferences saved in this browser. Projects and accounts will be kept.',
    })) setData(initialData);
  };
  const completeTask = (id) => sharedLists.update('tasks', (rows) => rows.map((task) => task.id === id ? { ...task, done: !task.done } : task));
  const deleteTask = async (task) => {
    if (!(await confirmAction({
      tone: 'delete', title: 'Delete task?', actionLabel: 'Delete task',
      message: `“${task.title}” will be removed from your follow-ups. This cannot be undone.`,
    }))) return;
    await sharedLists.update('tasks', (rows) => rows.filter(({ id }) => id !== task.id));
  };
  const addTask = async (event) => {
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
    if (!(await sharedLists.update('tasks', (rows) => [task, ...rows]))) return;
    setShowTaskForm(false);
  };

  const addContact = async (event) => {
    event.preventDefault();
    if (!canManage('contacts')) return;
    const form = new FormData(event.currentTarget);
    const name = String(form.get('name')).trim();
    const company = String(form.get('company')).trim();
    const email = String(form.get('email')).trim();
    const colors = ['orange', 'blue', 'purple', 'green', 'pink'];
    const person = { id: crypto.randomUUID(), name, company, email, phone: String(form.get('phone') || '').trim(), status: 'Lead', source: 'Added manually', initials: name.split(/\s+/).map((part) => part[0]).join('').slice(0, 2).toUpperCase(), color: colors[contacts.length % colors.length] };
    if (!(await sharedLists.update('contacts', (rows) => [person, ...rows]))) return;
    setShowAdd(false);
    setQuery('');
    setSection('contacts');
  };

  const deleteContact = async (person) => {
    if (!canManage('contacts') || !person.id) return;
    if (!(await confirmAction({
      tone: 'delete', title: 'Delete contact?', actionLabel: 'Delete contact',
      message: `Permanently remove ${person.name} (${person.email}) from the contact list? Client accounts are unaffected. This cannot be undone.`,
    }))) return;
    await sharedLists.update('contacts', (rows) => rows.filter((contact) => contact.id !== person.id));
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
      return message;
    }
    const { employee } = result;
    setSavedDesignations((names) => employmentOptions([...names, employee.designation]));
    updateEmployeeRows((rows) => [employee, ...rows.filter((item) => item.id !== employee.id)]);
    setShowEmployeeForm(false);
    setEmployeeFilters({});
    setSection('employees');
    const emailNotice = employeeEmailNotice(employee.invitationStatus);
    const offerNotice = {
      failed: 'Open Offer letter to review the email failure and retry.',
      sent: 'The email provider accepted the offer letter.',
      sending: 'The offer letter email is being sent.',
      pending: 'The offer letter email is queued.',
    }[employee.offerLetterEmail?.status];
    const needsReview = ['Failed', 'Needs review'].includes(employee.invitationStatus) || employee.offerLetterEmail?.status === 'failed';
    notify(`${employee.name} · ${employee.employeeId}\n${emailNotice} The offer letter is available in the employee portal. ${offerNotice || ''}`,
      needsReview ? 'warning' : 'success', 'Employee account created');
    return '';
  };

  const saveClient = async (form) => {
    const body = clientRequestBody(form, !editingClient);
    if (editingClient) {
      const { client } = await apiRequest(`/clients/${editingClient.id}`, { method: 'PATCH', body });
      updateClientRows((current) => current.map((item) => item.id === client.id ? client : item));
      if (!matchesClient(client, clientFilters)) setClientFilters({});
      notify(`Updated client ${client.clientId}.`);
    } else {
      const { client } = await apiRequest('/clients', { method: 'POST', body });
      rememberClient(client);
      notify(`Created client ${client.clientId}. ${clientInvitationNotice(client.invitationStatus)}`, ['Failed', 'Needs review'].includes(client.invitationStatus) ? 'warning' : 'success');
    }
    setShowClientForm(false);
    setEditingClient(null);
  };

  const retryClientInvitation = async (client) => {
    if (client.legacyInvitation && client.invitationStatus !== 'Pending' && !(await confirmAction({
      tone: 'send', title: 'Send new sign-in details?', actionLabel: 'Send details',
      message: `The new sign-in details will be sent to ${client.email} and replace the current password.`,
    }))) return;
    try {
      const { invitationStatus, legacyInvitation } = await apiRequest(`/clients/${client.id}/retry-invitation`, {
        method: 'POST', body: { replaceLegacyPassword: Boolean(client.legacyInvitation) },
      });
      updateClientRows((current) => current.map((item) => item.id === client.id ? { ...item, invitationStatus, legacyInvitation } : item));
      notify(`${client.clientId} · ${clientInvitationNotice(invitationStatus)}`, ['Failed', 'Needs review'].includes(invitationStatus) ? 'warning' : 'success');
    } catch (error) {
      notify(error.message || 'Could not retry the client sign-in email.', 'error');
    }
  };

  const setClientStatus = async (client) => {
    const status = client.status === 'Active' ? 'Inactive' : 'Active';
    try {
      const { client: updated } = await apiRequest(`/clients/${client.id}`, { method: 'PATCH', body: JSON.stringify({ status }) });
      updateClientRows((current) => current.map((item) => item.id === client.id ? updated : item));
    } catch (error) { notify(error.message || 'Could not update client status.', 'error'); }
  };

  const deleteClient = async (client) => {
    if (!(await confirmAction({
      tone: 'delete', title: 'Delete client account?', actionLabel: 'Delete account',
      message: `Permanently remove ${client.name} (${client.clientId}) and their sign-in data? Quotes, invoices and projects will be kept.`,
    }))) return;
    try {
      await apiRequest(`/clients/${client.id}`, { method: 'DELETE' });
      updateClientRows((current) => current.filter((item) => item.id !== client.id));
      notify(`Deleted client ${client.clientId}.`);
    } catch (error) { notify(error.message || 'Could not delete client.', 'error'); }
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
      return message;
    }
    const { employee, releasedEmployeeNumber } = result;
    setSavedDesignations((names) => employmentOptions([...names, employee.designation]));
    updateEmployeeRows((rows) => rows.map((item) => item.id === editingEmployee.id ? employee : item));
    const notice = employee.employeeId === editingEmployee.employeeId
      ? `Updated ${employee.employeeId}.`
      : `Employee ID changed to ${employee.employeeId}.`;
    notify(releasedEmployeeNumber
      ? `${notice} You can reuse number ${releasedEmployeeNumber} with another employee’s joining date.`
      : notice, 'success', 'Employee details saved');
    setEditingEmployee(null);
    setShowEmployeeForm(false);
    if (!matchesEmployee(employee, employeeFilters)) setEmployeeFilters({});
    return '';
  };

  const resendEmployeeSignIn = async (employee) => {
    if (!(await confirmAction({
      tone: 'send', title: 'Send new sign-in details?', actionLabel: 'Send details',
      message: `Send the employee ID and a new password to ${employee.email}? The current password will be replaced once the email provider accepts the message.`,
    }))) return;
    try {
      const { invitationStatus } = await apiRequest(`/employees/${employee.id}/retry-invitation`, {
        method: 'POST', body: { retryPending: employee.invitationStatus === 'Pending' },
      });
      updateEmployeeRows((rows) => rows.map((item) => item.id === employee.id ? { ...item, invitationStatus } : item));
      notify(`${employee.employeeId} · ${employeeEmailNotice(invitationStatus)}`, ['Failed', 'Needs review'].includes(invitationStatus) ? 'warning' : 'success');
    } catch (error) {
      notify(error.message || 'Could not resend the sign-in email.', 'error');
    }
  };

  const toggleEmployeeStatus = (employee) => {
    const status = employee.status === 'Active' ? 'Inactive' : 'Active';
    apiRequest(`/employees/${employee.id}`, { method: 'PATCH', body: JSON.stringify({ status }) })
      .then(({ employee: updated }) => {
        updateEmployeeRows((rows) => rows.map((item) => item.id === employee.id ? updated : item));
        notify(`${employee.employeeId} is now ${status.toLowerCase()}.`);
      }).catch((error) => notify(error.message || 'Could not update employee status.', 'error'));
  };

  const deleteEmployee = async (employee) => {
    if (!(await confirmAction({
      tone: 'delete', title: 'Delete employee?', actionLabel: 'Delete employee',
      message: `This permanently removes ${employee.name} (${employee.employeeId}), their account, documents, attendance, payroll history and payslips. Their email and employee number can be reused. This cannot be undone.`,
    }))) return;
    apiRequest(`/employees/${employee.id}`, { method: 'DELETE' })
      .then(({ fileCleanupFailed }) => {
        updateEmployeeRows((rows) => rows.filter((item) => item.id !== employee.id));
        notify(`Deleted ${employee.employeeId}.${fileCleanupFailed ? ' Some Cloudinary files could not be removed. Check file storage.' : ''}`, fileCleanupFailed ? 'warning' : 'success');
      }).catch((error) => notify(error.message || 'Could not delete employee.', 'error'));
  };

  const updateSettings = (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setData((current) => ({ ...current, settings: { ...current.settings, displayName: String(form.get('displayName')).trim(), jobTitle: String(form.get('jobTitle')).trim(), phone: String(form.get('phone')).trim() } }));
    notify('Your profile settings have been saved.');
    setSection('overview');
  };
  const updateAvatar = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) { notify('Choose an image file for your profile photo.', 'error'); return; }
    if (file.size > 8 * 1024 * 1024) { notify('Choose an image smaller than 8 MB.', 'error'); return; }
    try {
      const body = new FormData();
      body.append('file', file);
      const { asset } = await apiRequest('/uploads/profile-image', { method: 'POST', body });
      setData((current) => ({ ...current, settings: { ...current.settings, avatar: asset } }));
      notify('Your profile photo has been saved.');
    } catch (error) { notify(error.message || 'Could not upload that image. Try again.', 'error'); }
    event.target.value = '';
  };
  const removeAvatar = async () => {
    try {
      await apiRequest('/uploads/profile-image', { method: 'DELETE' });
      setData((current) => ({ ...current, settings: { ...current.settings, avatar: '' } }));
      notify('Profile photo removed from Cloudinary and your account.');
    } catch (error) { notify(error.message || 'Could not remove the profile photo. Try again.', 'error'); }
  };

  const logout = async () => { await clearPortalSession().catch(() => {}); router.replace('/login'); };
  function openProfile(account) {
    directoryScroll.current = { section, top: contentRef.current?.scrollTop || 0 };
    const path = section === 'clients' ? clientProfilePath(account) : employeeProfilePath(account);
    window.history.pushState({ directoryPath }, '', path);
  }
  function backToDirectory() {
    if (window.history.state?.directoryPath === directoryPath) window.history.back();
    else window.history.replaceState(null, '', directoryPath);
  }
  function editClient(client) {
    setEditingClient(client);
    setShowClientForm(true);
  }
  function quoteClient(client) {
    selectSection('quotes', { create: true, clientId: client.id });
  }
  function editEmployee(employee) {
    setEditingEmployee(employee);
    setShowEmployeeForm(true);
  }
  const selectSection = (id, target = null) => {
    setOverviewTarget(target);
    setSection(id);
    setMobileNav(false);
    if (id === 'payroll' && window.location.pathname !== '/employee-payments') router.push('/employee-payments');
    const destination = id === 'employees' && canBrowseEmployees ? employeeDirectoryPath
      : id === 'clients' && canBrowseClients ? clientDirectoryPath : '';
    if (destination) {
      if (profileId && destination === directoryPath) backToDirectory();
      else window.history.replaceState(null, '', destination);
    } else if (id !== 'payroll' && (permissionsOpen || directoryPath || window.location.pathname === '/employee-payments')) {
      window.history.replaceState(null, '', '/portal');
    }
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
            if (id === 'admin-overview') return Boolean(pages[id]);
            if (id === 'attendance-management') return attendanceAccess?.canManage || Boolean(pages[id]);
            if (id === 'attendance') return attendanceAccess?.canMark;
            if (session?.quoteClientAdmin) return ['quotes', 'clients', 'settings'].includes(id);
            if (pages[id]) return true;
            if (id === 'my-salary') return session?.role === 'employee';
            return session?.role === 'admin' || ['overview', 'packages', 'quotes', 'clients', 'leads', 'settings'].includes(id);
          }).map(({ id, label, icon }) => (
            <WorkspaceNavItem
              key={id}
              icon={icon}
              level={pages[id]}
              label={id === 'leads' && session?.role === 'employee' && !pages.leads ? 'Projects' : label}
              active={section === id || (permissionsOpen && id === 'employees')}
              count={id === 'tasks' ? tasks.filter((task) => !task.done).length : undefined}
              onSelect={() => selectSection(id)}
            />
          ))}
        </nav>
        <div className="crm-sidebar-bottom"><div className="crm-user"><ProfileAvatar settings={data.settings} fallback={session?.email} /><span className="crm-user-detail"><strong>{data.settings.displayName}</strong><small>{session?.email}</small></span><button className="crm-icon-button crm-logout" type="button" onClick={logout} aria-label="Log out"><LogOut size={16} /></button></div></div>
      </aside>

      <main className="crm-main" inert={mobileNav}>
        <header className="crm-topbar"><button ref={drawerTriggerRef} className="crm-icon-button crm-menu-button" type="button" onClick={() => setMobileNav(!mobileNav)} aria-label="Open navigation" aria-controls="crm-navigation" aria-expanded={mobileNav}><Menu size={19} /></button><WorkspaceBreadcrumb workspace={permissionsOpen ? 'Employees' : profileId ? (inClients ? 'Clients' : 'Employees') : 'Workspace'} section={permissionsOpen ? 'Access Permission' : profileId ? (inClients ? 'Client profile' : 'Employee profile') : section === 'leads' && session?.role === 'employee' && !pages.leads ? 'Projects' : sections.find((item) => item.id === section)?.label} /><div className="crm-top-actions"><span className="crm-today"><CalendarDays size={15} />{todayLabel}</span><button type="button" className="crm-top-avatar" aria-label="Open profile settings" onClick={() => selectSection('settings')}><ProfileAvatar settings={data.settings} fallback={session?.email} /></button></div></header>

        <div className="crm-content" ref={contentRef} style={permissionsOpen ? { paddingBottom: 0 } : undefined}>
          {['admin', 'employee'].includes(session?.role) && <WorkspaceBirthdays key={session.id} />}
          {section === 'overview' && session?.role === 'employee' && <EmployeeOverview employee={employeeProfile || {}} session={session} settings={data.settings} canMark={attendanceAccess?.canMark} onNavigate={selectSection} />}

          {permissionsOpen && <AccessPermission onBack={() => selectSection('employees')}
            localLists={{ contacts: data.contacts, tasks: data.tasks }} onShared={sharedLists.refresh} />}

          {section === 'admin-overview' && adminOverviewAccess && (adminSummary?.unavailable
            ? <PortalAlert title="Overview unavailable" message="Could not load the admin overview. Reopen the page to try again." onDismiss={() => selectSection('overview')} />
            : adminSummary
            ? <AdminOverview name={session.name} {...adminSummary} readOnly
                onNavigate={(target, options) => {
                  if (['leads', 'tasks', 'contacts'].includes(target) && !pages[target]) {
                    notify('Ask the workspace admin for access to this page.', 'warning'); return;
                  }
                  selectSection(target, options);
                }} />
            : <p role="status">Loading admin overview…</p>)}

          {section === 'overview' && isWorkspaceAdmin && (
            <AdminOverview
              name={data.settings.displayName || session.name || 'Admin'}
              projects={projects}
              tasks={tasks}
              contacts={contacts}
              onNavigate={selectSection}
              onAddContact={() => setShowAdd(true)}
              onAddTask={() => setShowTaskForm(true)}
              onToggleTask={completeTask}
              shared={Object.keys(sharedLists.shared).length > 0} onRestore={restoreSamples}
              onRetry={retryProjects}
            />
          )}

          {section === 'contacts' && canView('contacts') && <>
            <div className="crm-page-heading">
              <div>
                <div className="crm-eyebrow">RELATIONSHIP DIRECTORY</div>
                <h1>Contacts</h1>
                <p>Keep customer and prospect details easy to find.</p>
              </div>
              {canManage('contacts') && <button className="crm-primary-button" onClick={() => setShowAdd(true)} type="button" disabled={!sharedLists.ready}><Plus size={17} /> Add contact</button>}
            </div>
            <section className="crm-panel crm-full-panel">
              <div className="crm-list-toolbar">
                <div>
                  <h2>All contacts <span className="crm-count-pill">{contacts.length}</span></h2>
                  <p>{sharedLists.shared.contacts ? 'Shared with the permitted team.' : 'These contacts are saved in this browser.'}</p>
                </div>
                <label className="crm-search"><Search size={16} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search contacts…" aria-label="Search contacts" /></label>
              </div>
              <ContactTable contacts={filteredContacts} onDelete={canManage('contacts') ? deleteContact : undefined} searching={Boolean(query)} />
            </section>
          </>}

          {section === 'employees' && canBrowseEmployees && <>
            <PortalAlert message={employeeListError} title="Employee list unavailable" onDismiss={() => setEmployeeListError('')} onRetry={refreshEmployees} />
            {profileId ? <EmployeeProfilePage key={profileId} employee={selectedEmployee}
              loading={employeeListLoading} error={employeeListError} onBack={backToDirectory}
              onEdit={canManage('employees') && !selectedEmployee?.protectedAccount ? editEmployee : undefined}
              onOffer={canManage('employees') && !selectedEmployee?.protectedAccount ? setOfferEmployee : undefined} onRefresh={refreshEmployees}
              slips={selectedEmployee?.previousSalarySlipIds?.length
                ? <PreviousSalarySlipLinks slipIds={selectedEmployee.previousSalarySlipIds} employeeId={selectedEmployee.id} />
                : null} />
              : <EmployeeDirectory employees={data.employees} loading={employeeListLoading} error={employeeListError}
                  filters={employeeFilters} setFilters={setEmployeeFilters} onRefresh={refreshEmployees}
                  onPermissions={isWorkspaceAdmin ? () => window.history.pushState(null, '', accessPath) : undefined}
                  onAdd={canManage('employees') ? () => { setEditingEmployee(null); setShowEmployeeForm(true); } : undefined}
                  actions={{
                    view: openProfile, ...(canManage('employees') && {
                      offer: setOfferEmployee, edit: editEmployee,
                      resend: resendEmployeeSignIn, status: toggleEmployeeStatus, remove: deleteEmployee,
                    }),
                  }} />}
          </>}

          {section === 'clients' && canBrowseClients && <>
            <PortalAlert title="Client list unavailable" message={clientListError}
              onDismiss={() => setClientListError('')} onRetry={refreshClients} />
            {profileId ? <ClientProfilePage key={profileId + (pages.quotes || '')} fullDirectory={fullClients} client={selectedClient}
              loading={clientListLoading} error={clientListError} onRefresh={refreshClients}
              onBack={backToDirectory} onEdit={canManageClients ? editClient : undefined} onQuote={quoteClient} />
              : <ClientDirectory fullDirectory={fullClients} clients={clients} loading={clientListLoading} error={clientListError}
                  filters={clientFilters} setFilters={setClientFilters} onRefresh={refreshClients}
                  onAdd={() => editClient(null)} actions={{
                    view: openProfile, quote: quoteClient,
                    ...(canManageClients && {
                      edit: editClient, resend: retryClientInvitation, status: setClientStatus, remove: deleteClient,
                    }),
                  }} />}
          </>}

          {section === 'attendance' && (attendanceAccess?.canMark ? <EmployeeAttendance /> : <p>Attendance access is unavailable.</p>)}
          {section === 'attendance-management' && (attendanceAccess?.canManage || pages[section] ? <AttendanceManagement key={pages[section]} delegateId={attendanceAccess?.canManage ? null : session.id} readOnly={!attendanceAccess?.canManage && pages[section] === 'view'} /> : <p>Attendance access is unavailable.</p>)}
          {section === 'payroll' && canView('payroll') && <PayrollWorkspace key={pages.payroll} userId={session.id} access={payrollAccess} />}
          {section === 'my-salary' && session?.role === 'employee' && <MySalary />}
          {section === 'analytics' && canView('analytics') && <VisitorAnalytics />}

          {section === 'leads' && <ProjectManagement key={[pages.leads, session.employeeProfile?.designation].join(':')} session={session} projects={projects || []} onProjectsChange={setProjects} initialView={overviewTarget} />}

          {section === 'tasks' && canView('tasks') && <><div className="crm-page-heading"><div><div className="crm-eyebrow">DON’T LET A GOOD CONVERSATION GO COLD</div><h1>Tasks & follow-ups</h1><p>{tasks.filter((task) => !task.done).length} tasks waiting for you.</p></div>{canManage('tasks') && <button className="crm-primary-button" disabled={!sharedLists.ready} onClick={() => setShowTaskForm(true)} type="button"><Plus size={17} /> Add task</button>}</div><section className="crm-panel crm-full-panel"><div className="crm-list-toolbar"><div><h2>All follow-ups</h2><p>Mark a task complete when it’s taken care of.</p></div><span className="crm-task-progress">{tasks.filter((task) => task.done).length} of {tasks.length} done</span></div><div className="crm-task-list crm-task-list-full">
            {tasks.length ? tasks.map((task) => <TaskRow key={task.id} task={task} onToggle={canManage('tasks') ? completeTask : undefined} onDelete={canManage('tasks') ? deleteTask : undefined} />) : <p className="crm-empty">No tasks or follow-ups yet.</p>}
          </div></section></>}

          {section === 'packages' && <PackageCatalog key={pages.packages} isAdmin={canManage('packages')} isEmployee={session?.role === 'employee'}
            onQuote={(plan) => selectSection('quotes', { create: true, plan })} />}

          {section === 'quotes' && ['admin', 'employee'].includes(session?.role) && (
            <QuoteManagement key={pages.quotes + ':' + pages.clients} role={canManage('quotes') ? 'admin' : session.role}
              ownId={pages.quotes === 'view' ? session.id : null} canManageClients={canManageClients} onClientCreated={rememberClient} initialCreate={overviewTarget?.create} initialPackage={overviewTarget?.plan} initialClientId={overviewTarget?.clientId} />
          )}

          {section === 'blog' && canView('blog') && <BlogManagement key={pages.blog} readOnly={pages.blog === 'view'} />}

          {section === 'settings' && <><div className="crm-page-heading"><div><div className="crm-eyebrow">MAKE YOUR WORKSPACE YOURS</div><h1>Profile settings</h1><p>Update the name, photo, and contact details shown in your workspace.</p></div></div><section className="crm-panel crm-settings-panel"><div className="crm-settings-title"><div><h2>Your profile</h2><p>These details appear in your CRM sidebar and dashboard greeting.</p></div></div><div className="crm-photo-editor"><ProfileAvatar settings={data.settings} fallback={session?.email} large /><div><strong>Profile photo</strong><p>Choose a photo to personalize your account.</p><label className="crm-secondary-button crm-upload-button">Upload photo<input type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/avif" onChange={updateAvatar} /></label>{data.settings.avatar && <button className="crm-remove-photo" type="button" onClick={removeAvatar}>Remove photo</button>}</div></div><form className="crm-settings-form" onSubmit={updateSettings}><label>Profile name<input name="displayName" required defaultValue={data.settings.displayName} key={`${section}-${data.settings.displayName}`} placeholder="Your name" /></label><label>Job title<input name="jobTitle" defaultValue={data.settings.jobTitle} key={`title-${data.settings.jobTitle}`} placeholder="e.g. Workspace Admin" /></label><label>Account email<input value={session?.email || ''} readOnly /><small>This is the email on your employee account.</small></label><label>Phone number<input name="phone" type="tel" defaultValue={data.settings.phone} key={`phone-${data.settings.phone}`} placeholder="+91 …" /></label><div className="crm-form-actions"><button className="crm-primary-button" type="submit">Save profile</button></div></form></section><section className="crm-panel crm-settings-panel crm-preferences"><h2>Workspace preferences</h2><p>{session?.role === 'admin' ? 'Project records, assignments, and activity history are stored in MongoDB. Contacts and follow-ups are saved in this browser until shared. Preferences stay on this device.' : 'Your profile photo is saved to your account. Display preferences are saved on this device.'}</p>{isWorkspaceAdmin && !Object.keys(sharedLists.shared).length && <button className="crm-secondary-button" type="button" onClick={() => { setData(initialData); notify('CRM sample data and profile settings have been restored.'); }}>Restore sample data</button>}</section></>}
        </div>
      </main>
      {mobileNav && <button className="crm-mobile-scrim" tabIndex={-1} aria-label="Close navigation" onClick={() => setMobileNav(false)} />}
      {showAdd && canManage('contacts') && <div className="crm-modal-backdrop" role="presentation"><section className="crm-modal" role="dialog" aria-modal="true" aria-labelledby="add-contact-title"><div className="crm-modal-heading"><div><div className="crm-eyebrow">GROW YOUR RELATIONSHIPS</div><h2 id="add-contact-title">Add a contact</h2><p>Save a customer or prospect to your directory.</p></div><button className="crm-icon-button" type="button" onClick={() => setShowAdd(false)} aria-label="Close"><X size={18} /></button></div><form className="crm-contact-form" onSubmit={addContact}><label>Full name<input name="name" required placeholder="e.g. Aditi Roy" autoFocus /></label><label>Company<input name="company" required placeholder="e.g. Acme Studio" /></label><label>Email address<input name="email" type="email" required placeholder="name@company.com" /></label><label>Phone <span>(optional)</span><input name="phone" type="tel" placeholder="+91 …" /></label><div className="crm-form-actions"><button type="button" className="crm-secondary-button" onClick={() => setShowAdd(false)}>Cancel</button><button className="crm-primary-button" type="submit"><Plus size={16} /> Save contact</button></div></form></section></div>}
      {showTaskForm && canManage('tasks') && <div className="crm-modal-backdrop" role="presentation">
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
      {offerEmployee && canManage('employees') && <OfferLetterModal key={offerEmployee.id} employee={offerEmployee} onClose={() => setOfferEmployee(null)} onSaved={(employee) => {
        updateEmployeeRows((rows) => rows.map((item) => item.id === employee.id
          ? { ...item, offerLetter: employee.offerLetter, offerLetterUpdates: employee.offerLetterUpdates, offerLetterEmail: employee.offerLetterEmail } : item));
      }} />}
      {showEmployeeForm && canManage('employees') && <EmployeeForm key={editingEmployee?.id || 'new-employee'} employee={editingEmployee}
        employees={data.employees} savedDesignations={savedDesignations}
        onClose={() => { setShowEmployeeForm(false); setEditingEmployee(null); }} onSubmit={editingEmployee ? updateEmployee : addEmployee} />}
      {showClientForm && <ClientForm canManage={canManageClients} key={editingClient?.id || 'new-client'} client={editingClient} invitation={!editingClient} onClose={() => { setShowClientForm(false); setEditingClient(null); }} onSubmit={saveClient} />}
      {confirmation}
      {workspaceError ? (
        <PortalAlert title="Workspace update" message={workspaceError} onDismiss={() => { setWorkspaceError(''); setFeedback(null); }} />
      ) : feedback && <PortalAlert {...feedback} onDismiss={() => setFeedback(null)} />}
    </div>
  );
}

function ContactTable({ contacts, onDelete, searching = false }) {
  return (
    <div className="crm-table-wrap" role="region" tabIndex={0} aria-label="Contact table">
      <table role="table" className="crm-responsive-table crm-table">
        <thead role="rowgroup">
          <tr role="row">
            <th role="columnheader" scope="col">CONTACT</th>
            <th role="columnheader" scope="col">COMPANY</th>
            <th role="columnheader" scope="col">EMAIL</th>
            <th role="columnheader" scope="col">STATUS</th>
            <th role="columnheader" scope="col">SOURCE</th>
            {onDelete && <th role="columnheader" scope="col">ACTIONS</th>}
          </tr>
        </thead>
        <tbody role="rowgroup">
          {contacts.length ? contacts.map((person) => (
            <tr role="row" key={person.id}>
              <td role="cell">
                <div className="crm-table-person">
                  <span className={`crm-avatar crm-avatar-${person.color}`}>{person.initials}</span>
                  <span><strong>{person.name}</strong><small>{person.phone || 'Phone not added'}</small></span>
                </div>
              </td>
              <td role="cell" data-label="Company">{person.company}</td>
              <td role="cell" data-label="Email"><a href={`mailto:${person.email}`}>{person.email}</a></td>
              <td role="cell" data-label="Status"><span className={`crm-contact-status ${person.status === 'Customer' ? 'customer' : 'lead'}`}><i />{person.status}</span></td>
              <td role="cell" data-label="Source">{person.source}</td>
              {onDelete && (
                <td role="cell">
                  <button type="button" aria-label={`Delete contact ${person.name}`} onClick={() => onDelete(person)}
                    className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg border border-red-200 px-3 text-sm font-semibold text-red-700 hover:bg-red-50 focus-visible:outline-red-700 lg:min-h-9">
                    <Trash2 size={15} aria-hidden="true" /> Delete
                  </button>
                </td>
              )}
            </tr>
          )) : (
            <tr role="row"><td role="cell" colSpan={onDelete ? 6 : 5} className="crm-empty">
              {searching ? 'No matching contacts. Try another search.' : 'No contacts yet.'}
            </td></tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
function TaskRow({ task, onToggle, onDelete }) {
  const date = /^\d{4}-\d{2}-\d{2}$/.test(task.date)
    ? new Date(`${task.date}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
    : task.date;
  return (
    <div className={`crm-task-row ${task.done ? 'is-done' : ''}`}>
      <button type="button" className={`crm-task-check ${task.done ? 'checked' : ''}`} disabled={!onToggle} onClick={() => onToggle(task.id)} aria-label={task.done ? 'Mark task incomplete' : 'Mark task complete'}>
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
    <section className={`crm-modal crm-employee-modal ${directory.editor}`} role="dialog" aria-modal="true" aria-labelledby="add-employee-title">
      <div className="crm-modal-heading"><div><div className="crm-eyebrow">TEAM & ACCESS</div><h2 id="add-employee-title">{employee ? 'Edit employee details' : 'Create employee profile'}</h2><p>{employee ? `Update ${employee.employeeId}'s profile and pay details.` : 'The employee ID is generated from the joining date.'}</p></div><button className="crm-icon-button" type="button" disabled={submitting} onClick={onClose} aria-label="Close"><X size={18} /></button></div>
      <form className="crm-contact-form crm-employee-form" onSubmit={handleSubmit} data-open-picker-on-tab={employee ? undefined : true}>
        <PortalAlert message={submitError} title="Check employee details" onDismiss={() => setSubmitError('')} />
        <DirectoryPhoto kind="Employee" account={employee} disabled={submitting} />
        <div className="crm-form-section-label">PERSONAL DETAILS</div>
        <div className={`crm-form-grid ${directory.personal}`}>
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
          billingAddress: String(form.get('billingAddress') || '').trim(),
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
      setNoticeType('success'); setNotice('Your profile photo has been saved.');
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
          <WorkspaceNavItem key={id} label={label} icon={icon} active={section === id || (permissionsOpen && id === 'employees')} onSelect={() => { setSection(id); setMobileNav(false); }} />
        ))}
      </nav>
      <div className="crm-sidebar-bottom"><div className="crm-help-card"><div className="crm-help-icon"><Building2 size={16} /></div><strong>Need help with your account?</strong><p>Contact your Beltus account manager for support with your project.</p></div><div className="crm-user"><ProfileAvatar settings={{ displayName: account.name, avatar: account.profileImage }} fallback={account.email} /><span className="crm-user-detail"><strong>{account.name}</strong><small>{account.email}</small></span><button className="crm-icon-button crm-logout" type="button" onClick={onLogout} aria-label="Log out"><LogOut size={16} /></button></div></div>
    </aside>
    <main className="crm-main" inert={mobileNav}>
      <header className="crm-topbar"><button ref={drawerTriggerRef} className="crm-icon-button crm-menu-button" type="button" onClick={() => setMobileNav((open) => !open)} aria-label="Open navigation" aria-controls="crm-navigation" aria-expanded={mobileNav}><Menu size={19} /></button><WorkspaceBreadcrumb workspace="Client workspace" section={section === 'overview' ? 'Overview' : section === 'services' ? 'Services' : 'Settings'} /><div className="crm-top-actions"><button type="button" className="crm-top-avatar" aria-label="Open profile settings" onClick={() => setSection('settings')}><ProfileAvatar settings={{ displayName: account.name, avatar: account.profileImage }} fallback={account.email} /></button><button className="crm-secondary-button" type="button" onClick={onLogout}><LogOut size={15} /> Log out</button></div></header>
      <div className="crm-content">
        <PortalAlert tone={noticeType} message={notice} onDismiss={() => setNotice('')} />
        {section === 'services' ? <ClientServices /> : section === 'overview' ? <>
          <div className="crm-page-heading"><div><div className="crm-eyebrow">CLIENT WORKSPACE · {account.clientId}</div><h1>Welcome, {account.name.split(/\s+/)[0]}</h1><p>Your account and project details, as saved by your Beltus team.</p></div><span className="crm-contact-status customer"><i />Active account</span></div>
          <section className="crm-panel crm-settings-panel"><div className="crm-settings-title"><div><h2>Account overview</h2><p>These details are linked to your Client Portal login.</p></div></div><div className="crm-profile-grid">{profileFields.map(([label, value]) => <div className="crm-profile-field" key={label}><span>{label}</span><strong>{displayValue(value)}</strong></div>)}</div></section>
          <section className="crm-panel crm-settings-panel"><div className="crm-settings-title"><div><h2>Account notes</h2><p>Information added by your Beltus account manager.</p></div></div><p className="crm-private-note">{displayValue(account.notes)}</p><p className="crm-private-note">For changes to service or account notes, contact your Beltus account manager.</p></section>
        </> : <>
          <div className="crm-page-heading"><div><div className="crm-eyebrow">MAKE YOUR WORKSPACE YOURS</div><h1>Profile settings</h1><p>Update the contact details linked to your client account.</p></div></div>
          <section className="crm-panel crm-settings-panel"><div className="crm-settings-title"><div><h2>Your profile</h2></div></div>
            <div className="crm-photo-editor"><ProfileAvatar settings={{ displayName: account.name, avatar: account.profileImage }} fallback={account.email} large /><div><strong>Profile photo</strong><p>Choose a photo to personalize your workspace.</p><label className="crm-secondary-button crm-upload-button">Upload photo<input type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/avif" onChange={uploadPhoto} /></label>{account.profileImage && <button className="crm-remove-photo" type="button" onClick={removePhoto}>Remove photo</button>}</div></div>
            <form className="crm-settings-form" onSubmit={saveSettings}><label>Contact name<input name="name" required minLength="2" maxLength="160" value={account.name} onChange={(event) => setAccount((current) => ({ ...current, name: event.target.value }))} /></label><label>Company<input name="company" required maxLength="160" value={account.company || ''} onChange={(event) => setAccount((current) => ({ ...current, company: event.target.value }))} /></label><label>Account email<input value={account.email} readOnly /><small>Contact your account manager if your sign-in email needs to change.</small></label><label>Phone number<input name="phone" type="tel" maxLength="40" value={account.phone || ''} onChange={(event) => setAccount((current) => ({ ...current, phone: event.target.value }))} /></label><label className="crm-form-wide">Billing address<textarea name="billingAddress" rows="2" maxLength="360" defaultValue={account.billingAddress ?? account.address ?? ''} /></label><div className="crm-form-actions"><button className="crm-primary-button" type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save profile'}</button></div></form>
          </section>
        </>}
      </div>
    </main>
    {mobileNav && <button className="crm-mobile-scrim" tabIndex={-1} aria-label="Close navigation" onClick={() => setMobileNav(false)} />}
  </div>;
}

function ClientServices() {
  const [confirmAction, confirmation] = usePortalConfirm();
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
      await openQuotePdf(quote, { clientPortal: true, download, quotation: documentType === 'quote' });
    } catch (pdfError) { setError(pdfError.message || `Could not open this ${documentType} PDF.`); }
    finally { setBusyQuote(''); }
  };
  const respondToQuote = async (quote, status) => {
    if (status === 'Declined' && !(await confirmAction({
      tone: 'warning', title: 'Decline this quote?', actionLabel: 'Decline quote',
      message: `You’re about to decline quote ${quote.quoteNumber}.`,
    }))) return;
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
  const dateLabel = (value) => value ? new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }).format(new Date(value)) : '—';
  const quoteDetails = (quote) => <div className="crm-service-quote-details"><p>{quote.description || 'No additional description.'}</p><QuoteItems items={quote.items} /><div className="crm-service-total"><span>Subtotal</span><strong>{moneyLabel(quote.subtotal)}</strong><span>Discount</span><strong>− {moneyLabel(quote.discountTotal)}</strong><span>Tax ({quote.pricesIncludeTax || quote.taxTotal ? quote.taxRate : 0}%)</span><strong>{moneyLabel(quote.taxTotal)}</strong><b>Total due</b><b>{moneyLabel(quote.total)}</b></div>{quote.terms && <div className="crm-service-terms"><strong>Payment terms & conditions</strong><p>{quote.terms}</p></div>}</div>;
  return <>
    <div className="crm-page-heading"><div><div className="crm-eyebrow">YOUR BELTUS SERVICES</div><h1>Services & quotes</h1><p>Review your services, respond to quotes and download invoices.</p></div></div>
    {confirmation}
    <PortalAlert message={[notice, error].filter(Boolean).join(' ')}
      tone={error ? (notice ? 'warning' : 'error') : 'success'}
      onDismiss={() => { setNotice(''); setError(''); }} />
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
              <button className="crm-secondary-button" type="button" disabled={busyQuote === quote._id} onClick={() => openPdf(quote)}><FileText size={15} /> View quote PDF</button>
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

function EmployeeOverview({ employee, session, settings, canMark, onNavigate }) {
  const [selected, setSelected] = useState(0);
  const profileName = settings.displayName || session.name;
  const qualifications = employee.qualifications || [];
  const joined = employeeDate(employee.joiningDate);
  const displayValue = (value) => value !== undefined && value !== null && String(value).trim() ? String(value) : 'Not provided';
  const componentSummary = (items) => items?.length ? items.map((item) => `${item.label}: ${money(Number(item.amount) || 0)}`).join(', ') : 'None';
  const profileSections = [
    ['Personal details', Users, [
      ['Full legal name', session.name],
      ...(profileName !== session.name ? [['Profile name', profileName]] : []),
      ['Work email', session.email], ['Phone number', settings.phone || employee.phone],
      ['Date of birth', employeeDate(employee.dob)], ['Gender', employee.gender], ['Current address', employee.address],
      ['Permanent address', employee.permanentAddress],
      ['Nationality', employee.nationality], ['Religion', employee.religion], ['Category', employee.category], ['Marital status', employee.maritalStatus],
    ]],
    ['Employment details', BriefcaseBusiness, [
      ['Employee ID', session.employeeId], ['Department', employee.department], ['Designation', employee.designation],
      ['Joining date', joined], ['Employment type', employee.employmentType],
      ...experienceRows(employee.experience),
    ], employee.previousSalarySlipIds?.length > 0 && <PreviousSalarySlipLinks key="previous-salary-slips" slipIds={employee.previousSalarySlipIds} />],
    ['Compensation', WalletCards, [
      ['Monthly basic salary', employee.basicSalary !== undefined ? money(Number(employee.basicSalary) || 0) : 'Not provided'],
      ['PF rate', employee.pfRate !== undefined ? `${employee.pfRate}%` : 'Not provided'],
      ['ESI rate', employee.esiRate !== undefined ? `${employee.esiRate}%` : 'Not provided'],
      ['Allowances', componentSummary(employee.allowances)], ['Deductions', componentSummary(employee.deductions)],
    ]],
    ['Bank & statutory details', Landmark, [
      ['Account holder name', employee.bankAccountHolder], ['Bank name', employee.bankName], ['IFSC code', employee.ifscCode],
      ['Account number', employee.bankAccountNumber], ['PAN number', employee.panNumber],
      ['PF account number', employee.pfAccountNumber], ['UAN', employee.uan],
    ]],
    ['Emergency contact', Activity, [
      ['Contact name', employee.emergencyName], ['Contact phone', employee.emergencyPhone],
    ]],
    ['Qualifications', GraduationCap],
  ];
  const [title, , rows, actions] = profileSections[selected];
  return <div className={overview.workspace}>
    <div className={overview.heading}>
      <h1>Welcome, {profileName.trim().split(/\s+/)[0]}</h1>
      <div className={overview.shortcuts}>
        {canMark && <button type="button" onClick={() => onNavigate('attendance')}><CalendarDays size={16} /> My attendance</button>}
        <button type="button" onClick={() => onNavigate('my-salary')}><WalletCards size={16} /> My payslips</button>
      </div>
    </div>
    <div className={overview.summary}>
      <section className={overview.profile} aria-label="Employee summary">
        <div className={overview.identity}>
          <ProfileAvatar settings={settings} fallback={profileName} large />
          <div>
            <h2>{profileName}</h2>
            <p>{[settings.jobTitle || employee.designation, employee.employmentType].filter(Boolean).join(' · ')}</p>
          </div>
          <button type="button" aria-label="Profile settings" title="Profile settings" onClick={() => onNavigate('settings')}>
            <Settings size={18} />
          </button>
        </div>
        <dl className={overview.facts}>
          <div><dt>Employee ID</dt><dd>{session.employeeId}</dd></div>
          <div><dt>Department</dt><dd>{employee.department || 'Not assigned'}</dd></div>
          <div><dt>Joined</dt><dd>{displayValue(joined)}</dd></div>
        </dl>
      </section>
      <MyOfferLetter key={session.id} employeeId={session.employeeId} />
    </div>

    <div className={overview.details}>
      <nav aria-label="Employee information" className={overview.menu}>
        <h2>My information</h2>
        {profileSections.map(([label, Icon], index) => <button key={label} type="button"
          aria-pressed={selected === index} aria-controls="employee-information" onClick={() => setSelected(index)}>
          <Icon size={17} />{label}
        </button>)}
        <select aria-label="Choose profile section" value={selected} onChange={(event) => setSelected(Number(event.target.value))}>
          {profileSections.map(([label], index) => <option key={label} value={index}>{label}</option>)}
        </select>
      </nav>
      <section className={overview.fields} id="employee-information" aria-labelledby="employee-information-title">
        <h2 id="employee-information-title" className="max-[880px]:sr-only">{title}</h2>
        {rows ? <dl>
          {rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{displayValue(value)}</dd></div>)}
        </dl> : qualifications.length ? <ul>
          {qualifications.map((item, index) => <li key={index}>
            <GraduationCap size={21} />
            <div><strong>{displayValue(item.qualification)}</strong>
              <p>{[item.institution, item.passingYear].filter(Boolean).join(' · ') || 'Details not provided'}</p>
              <p>{item.documentName || 'No document'}</p>
            </div>
          </li>)}
        </ul> : <p>No qualifications have been added to your profile yet.</p>}
        {actions && <div className="crm-form-actions">{actions}</div>}
      </section>
    </div>
  </div>;
}
