export const employeeDesignations = [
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

export const cleanTitle = (value) => String(value ?? '').trim().replace(/\s+/g, ' ');

export const designationKey = (value) => cleanTitle(value).toLowerCase();

// These are additional workspace capabilities. Personal pages remain available.
export const pageLevels = {
  'admin-overview': ['view'],
  contacts: ['view', 'manage'],
  tasks: ['view', 'manage'],
  leads: ['view', 'manage'],
  clients: ['view', 'manage'],
  quotes: ['view', 'manage'],
  packages: ['view', 'manage'],
  employees: ['view', 'manage'],
  'attendance-management': ['view', 'manage'],
  payroll: ['view', 'manage'],
  blog: ['view', 'manage'],
  analytics: ['view'],
};
