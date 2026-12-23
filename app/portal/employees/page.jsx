import { buildMetadata } from '@/lib/seo';

export { default } from '../page';

export const metadata = buildMetadata({
  title: 'Employees',
  description: 'Employee directory in your Beltus workspace.',
  path: '/portal/employees',
  noIndex: true,
});
