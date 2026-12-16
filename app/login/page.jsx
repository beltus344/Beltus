import PortalForm from '@/components/forms/PortalForm';
import { buildMetadata } from '@/lib/seo';

export const metadata = buildMetadata({
  title: 'Login to the Beltus Access Portal',
  description: 'Log in to your Beltus access portal account.',
  path: '/login',
  noIndex: true,
});

export default async function LoginPage({ searchParams }) {
  const params = await searchParams;
  const initialLoginType = ['client', 'employee'].includes(params?.type) ? params.type : 'admin';
  return (
    <section className="relative overflow-hidden bg-mist-50 py-12 sm:py-16 lg:py-24">
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-72 bg-gradient-to-b from-electric-100/50 to-transparent" />
      <div className="container-x relative">
        <PortalForm initialLoginType={initialLoginType} />
      </div>
    </section>
  );
}
