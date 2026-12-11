import PortalDashboard from '@/components/portal/PortalDashboard';
import { buildMetadata } from '@/lib/seo';

export const metadata = buildMetadata({
  title: 'Employee Payments',
  description: 'Beltus Software payroll workspace.',
  path: '/employee-payments',
  noIndex: true,
});

export default function EmployeePaymentsPage() {
  return <PortalDashboard initialSection="payroll" />;
}
