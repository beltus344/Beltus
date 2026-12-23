import { buildMetadata } from '@/lib/seo';

export { default } from '../../page';

export const metadata = buildMetadata({
  title: 'Access Permission',
  description: 'Manage workspace access by employee designation.',
  path: '/portal/employees/access-permission',
  noIndex: true,
});
