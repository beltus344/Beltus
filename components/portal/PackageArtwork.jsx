import { useId } from 'react';
import { Code2, GraduationCap, Megaphone, MousePointer2, Search, ShieldCheck, ShoppingBag, Target, TrendingUp, Layers3 } from 'lucide-react';
import styles from './PackageCatalog.module.css';

const symbols = {
  ecommerce: ShoppingBag, seo: Search, marketing: Megaphone, leads: Target,
  school: GraduationCap, software: Code2, amc: ShieldCheck,
};

// Small, decorative service illustrations follow the palette of the package card.
export default function PackageArtwork({ category, variant }) {
  const id = useId();
  const gradient = 'url(#' + id + ')';
  const website = category === 'websites';
  const chart = website ? variant % 3 === 1 : ['marketing', 'seo', 'leads'].includes(category);
  const code = website ? variant % 3 === 2 : category === 'software';
  const Symbol = website ? (chart ? TrendingUp : code ? Code2 : MousePointer2)
    : Object.hasOwn(symbols, category) ? symbols[category] : Layers3;
  return <svg viewBox="0 0 190 120" className={styles.art} aria-hidden="true" fill="none">
    <defs>
      <linearGradient id={id} x1="0" y1="0" x2=".8" y2="1">
        <stop stopColor="var(--light)" /><stop offset="1" stopColor="var(--deep)" />
      </linearGradient>
    </defs>
    <g fill="currentColor">
      <path d="M25 31q7 0 7-7 0 7 7 7-7 0-7 7 0-7-7-7M153 20q5 0 5-5 0 5 5 5-5 0-5 5 0-5-5-5" />
      <circle cx="21" cy="72" r="2.4" opacity=".5" />
      <circle cx="166" cy="43" r="3" opacity=".45" />
    </g>
    <g transform="translate(42 19) rotate(-8 55 41)">
      <rect x="1" y="4" width="111" height="80" rx="10" fill="currentColor" opacity=".32" />
      <rect width="111" height="80" rx="9" fill="white" stroke="white" strokeWidth="2" />
      <path d="M0 10Q0 0 10 0H101Q111 0 111 10V15H0Z" fill="var(--wash)" />
      {[9,15,21].map(x => <circle key={x} cx={x} cy="8" r="1.7" fill="currentColor" opacity=".72" />)}
      <rect x="32" y="5" width="58" height="6" rx="3" fill="white" />
      <g fill="var(--wash)">
        <rect x="7" y="22" width="97" height="38" rx="4" />
        <rect x="7" y="65" width="29" height="9" rx="2" />
        <rect x="41" y="65" width="29" height="9" rx="2" />
        <rect x="75" y="65" width="29" height="9" rx="2" />
      </g>
      {chart ? <>
        {[11,21,16,28,23,36].map((h, i) => <rect key={i} x={16+i*14} y={60-h} width="9" height={h} rx="2" fill={gradient} opacity={.45+i*.1} />)}
        <path d="M14 42 36 30 55 35 79 19 88 21" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
      </> : code ? <>
        <rect x="7" y="22" width="97" height="38" rx="4" fill={gradient} />
        <g stroke="#fff" strokeWidth="3" strokeLinecap="round">
          <path d="M16 31h21m-14 7h34m-34 7h18m-25 7h13" />
          <path d="M44 31h20m-16 14h28m-39 7h15" opacity=".5" />
        </g>
      </> : <>
        <rect x="13" y="30" width="31" height="4" rx="2" fill="currentColor" />
        <rect x="13" y="38" width="23" height="3" rx="1.5" fill="currentColor" opacity=".35" />
        <rect x="13" y="47" width="18" height="6" rx="3" fill={gradient} />
        <circle cx="84" cy="32" r="5" fill="#fff" />
        <path d="M36 60 58 35Q60 32 63 35L85 60Z" fill="var(--light)" />
        <path d="M54 60 76 41Q79 38 82 41L100 60Z" fill={gradient} />
      </>}
    </g>
    <g transform="translate(120 56) rotate(10 23 23)">
      <rect x="1" y="4" width="47" height="47" rx="13" fill="var(--deep)" opacity=".45" />
      <rect width="47" height="47" rx="13" fill={gradient} stroke="white" strokeOpacity=".8" strokeWidth="1.6" />
      <Symbol x="10" y="10" width="27" height="27" color="white" strokeWidth={2.1}
        fill={Symbol === MousePointer2 ? 'white' : 'none'} />
    </g>
  </svg>;
}
