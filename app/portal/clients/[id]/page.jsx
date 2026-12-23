import { buildMetadata } from '@/lib/seo';

export { default } from '../../page';

export const metadata = buildMetadata({
  title: 'Client profile',
  description: 'Client details in your Beltus workspace.',
  path: '/portal/clients',
  noIndex: true,
});
