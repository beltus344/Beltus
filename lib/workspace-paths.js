export const payrollPath = '/employee-payments';

export function isWorkspacePath(pathname) {
  return pathname === payrollPath || pathname === '/portal' || pathname.startsWith('/portal/');
}
