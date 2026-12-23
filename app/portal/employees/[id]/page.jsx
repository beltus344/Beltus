import { buildMetadata } from '@/lib/seo';

export { default } from '../../page';

export const metadata = buildMetadata({
  title: 'Employee profile',
  description: 'Employee details in your Beltus workspace.',
  path: '/portal/employees',
  noIndex: true,
});
