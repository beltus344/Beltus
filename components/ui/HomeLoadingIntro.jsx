import Image from 'next/image';
import styles from './BeltusLoading.module.css';

export default function HomeLoadingIntro() {
  return (
    <div className={`${styles.screen} ${styles.homeIntro}`} role="status" data-home-loading-intro>
      <div className={styles.content}>
        <div className={styles.emblem} aria-hidden="true">
          <span className={styles.orbit} />
          <Image className={styles.logo} src="/logo.png" alt="" width={86} height={86} loading="eager" unoptimized />
        </div>
        <div className={styles.wordmark}>Beltus</div>
        <p className={styles.homeLabel}>Loading</p>
      </div>
    </div>
  );
}
