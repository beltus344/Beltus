import Image from 'next/image';
import PortalForm from '@/components/forms/PortalForm';
import { buildMetadata } from '@/lib/seo';
import BrandArt from './BrandArt';
import styles from './login.module.css';

export const metadata = buildMetadata({
  title: 'Sign in to Beltus',
  description: 'Sign in to your Beltus workspace.',
  path: '/login',
  noIndex: true,
});

export default async function LoginPage({ searchParams }) {
  const params = await searchParams;
  const initialLoginType = ['client', 'employee'].includes(params?.type) ? params.type : 'admin';
  return (
    <section className={styles.page} aria-label="Sign in to Beltus">
      <div className={styles.card}>
        <BrandArt>
          <div className={styles.orbit}>
            <span className={styles.logo}>
              <Image src="/bill_logo.png" width={112} height={112} loading="eager" alt="Beltus" />
            </span>
          </div>
          <p className={styles.title}>
            Your workspace,<br />
            <span>ready when you are.</span>
          </p>
        </BrandArt>
        <PortalForm initialLoginType={initialLoginType} />
      </div>
    </section>
  );
}
