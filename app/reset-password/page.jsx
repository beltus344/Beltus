import ResetPasswordForm from '@/components/forms/ResetPasswordForm';
import { buildMetadata } from '@/lib/seo';

export const metadata = { ...buildMetadata({
  title: 'Reset your Beltus password',
  description: 'Set a new password for your Beltus account.',
  path: '/reset-password',
  noIndex: true,
}), referrer: 'no-referrer' };

export default async function ResetPasswordPage({ searchParams }) {
  const params = await searchParams;
  const token = typeof params?.token === 'string' ? params.token : '';

  return (
    <section className="relative overflow-hidden bg-mist-50 py-12 sm:py-16 lg:py-24">
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-72 bg-gradient-to-b from-electric-100/50 to-transparent" />
      <div className="container-x relative">
        <ResetPasswordForm token={token} />
      </div>
    </section>
  );
}
