import { buildMetadata } from '@/lib/seo';

export { default } from '../page';

export const metadata = buildMetadata({
  title: 'Clients',
  description: 'Client directory in your Beltus workspace.',
  path: '/portal/clients',
  noIndex: true,
});
