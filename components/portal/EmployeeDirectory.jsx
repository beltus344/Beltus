'use client';

import { FileText, Mail, Pencil, Trash2, UserRound, UserRoundCheck, UserX } from 'lucide-react';
import { compareEmployeeIds } from '@/backend/src/config/employee-id.mjs';
import AccountDirectory from './AccountDirectory';

export const employeeDirectoryPath = '/portal/employees';
export const employeeProfilePath = (employee) => employeeDirectoryPath + '/' + encodeURIComponent(employee.id);

export function matchesEmployee(employee, { query = '', department, status }) {
  if (status && employee.status !== status) return false;
  if (department && employee.department !== department) return false;
  return [employee.name, employee.employeeId, employee.department, employee.designation, employee.email, employee.phone]
    .join(' ').toLowerCase().includes(query.trim().toLowerCase());
}

const config = {
  kind: 'Employee', title: 'Employees', region: 'Team members', viewKey: 'beltus.employeeDirectory.view',
  idKey: 'employeeId', groupKey: 'department', groupLabel: 'Department', groupPlural: 'departments', column: 'Department',
  placeholder: 'Search by name, ID, email or role',
  summary: (total, groups) => total + (total === 1 ? ' team member' : ' team members') + ' · ' +
    groups + (groups === 1 ? ' department' : ' departments'),
  subtitle: (employee) => employee.designation || 'No designation',
  detail: (employee) => employee.department || 'No department',
  matches: matchesEmployee,
  compare: (a, b) => compareEmployeeIds(a.employeeId, b.employeeId),
  profilePath: employeeProfilePath,
  menu(employee, actions) {
    if (!actions.edit || employee.protectedAccount) return [['View Profile', UserRound, actions.view]];
    const active = employee.status === 'Active';
    return [
      ['View Profile', UserRound, actions.view],
      ['Edit Details', Pencil, actions.edit],
      active && ['Offer letter', FileText, actions.offer],
      active && [employee.invitationStatus === 'Pending' ? 'Retry queued sign-in email' : 'Resend Employee ID & password',
        Mail, actions.resend, undefined, employee.invitationStatus === 'Sending'],
      [active ? 'Deactivate Employee' : 'Activate Employee', active ? UserX : UserRoundCheck, actions.status, 'statusAction'],
      ['Delete Employee', Trash2, actions.remove, 'remove'],
    ];
  },
};

export default function EmployeeDirectory({ employees, ...props }) {
  return <AccountDirectory config={config} accounts={employees} {...props} />;
}
