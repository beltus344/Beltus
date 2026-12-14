import Image from 'next/image';
import styles from './BeltusLoading.module.css';

export default function BeltusLoading({ workspace = false }) {
  return (
    <div className={workspace ? `${styles.screen} ${styles.workspace}` : styles.screen} role="status">
      <div className={styles.content}>
        <div className={styles.emblem} aria-hidden="true">
          <span className={styles.orbit} />
          <Image className={styles.logo} src="/logo.png" alt="" width={68} height={68} unoptimized />
        </div>
        <p className={styles.label}>{workspace ? 'Loading your Beltus workspace…' : 'Loading Beltus…'}</p>
      </div>
    </div>
  );
}
