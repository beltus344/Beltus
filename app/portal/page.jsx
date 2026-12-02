import PortalDashboard from '@/components/portal/PortalDashboard';
import { buildMetadata } from '@/lib/seo';

export const metadata = buildMetadata({
  title: 'Beltus Access Portal',
  description: 'Your Beltus account portal.',
  path: '/portal',
  noIndex: true,
});

export default function PortalPage() {
  return <PortalDashboard />;
}
