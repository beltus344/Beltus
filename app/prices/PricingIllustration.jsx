import styles from './prices.module.css';

export default function PricingIllustration() {
  return (
    <svg className={styles.art} viewBox="0 0 460 260" aria-hidden="true" focusable="false" fill="none">
      <defs>
        <linearGradient id="pricing-copper" x2=".8" y2="1">
          <stop stopColor="#fff1cd" />
          <stop offset=".32" stopColor="#ffad71" />
          <stop offset=".72" stopColor="#d65e25" />
          <stop offset="1" stopColor="#ffbe83" />
        </linearGradient>
        <linearGradient id="pricing-edge" x2="0" y2="1">
          <stop stopColor="#ffbf82" />
          <stop offset=".25" stopColor="#8f3814" />
          <stop offset=".46" stopColor="#ffb975" />
          <stop offset=".8" stopColor="#9d3814" />
          <stop offset="1" stopColor="#ed8748" />
        </linearGradient>
        <linearGradient id="pricing-glass" x2=".85" y2=".85">
          <stop stopColor="#78422f" />
          <stop offset=".55" stopColor="#382425" />
          <stop offset="1" stopColor="#1c1315" />
        </linearGradient>
        <radialGradient id="pricing-light">
          <stop stopColor="#ffab6a" stopOpacity=".7" />
          <stop offset="1" stopColor="#e46028" stopOpacity="0" />
        </radialGradient>
        <g id="pricing-layer" strokeLinejoin="round">
          <path d="M116 157v9q0 5 9 9l93 39q12 5 24 0l93-39q9-4 9-9v-9" fill="#231718" stroke="#bc683d" />
          <path d="M125 150l93-39q12-5 24 0l93 39q18 8 0 16l-93 39q-12 5-24 0l-93-39q-18-8 0-16Z"
            fill="url(#pricing-glass)" stroke="url(#pricing-copper)" strokeWidth="1.5" />
          <path d="M139 177l40 17m129-12 9-4m6-3 5-2" stroke="#ffb36d" strokeWidth="2" strokeLinecap="round" />
        </g>
        <path id="pricing-wire" d="M15 126h49l34 34h69M39 76h40l32 32h75M54 207h36l28-28h39" />
        <path id="pricing-rupee" d="M-21-27h43m-43 14h43M-9-27C14-27 14 2-9 2h-10l29 28"
          strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" />
      </defs>

      <ellipse cx="230" cy="134" rx="193" ry="124" fill="url(#pricing-light)" opacity=".42" />
      {[false, true].map((mirrored) => (
        <g key={String(mirrored)} transform={mirrored ? 'translate(460 0) scale(-1 1)' : undefined}>
          <use href="#pricing-wire" stroke="#ed8a51" opacity=".38" />
          <use href="#pricing-wire" stroke="#ffbf8f" strokeWidth="2" strokeDasharray="12 148" className={styles.signal} />
          <circle cx="15" cy="126" r="3" fill="#ffb783" />
          <circle cx="39" cy="76" r="4" stroke="#e8834e" />
          <circle cx="54" cy="207" r="3" fill="#e8834e" />
        </g>
      ))}

      <use href="#pricing-layer" y="36" opacity=".65" />
      <use href="#pricing-layer" y="18" />
      <use href="#pricing-layer" />
      <ellipse cx="230" cy="158" rx="91" ry="33" fill="url(#pricing-light)" className={styles.reflection} />
      <ellipse cx="230" cy="158" rx="66" ry="21" stroke="#ffc599" strokeOpacity=".45" />

      <g className={styles.coin}>
        <g transform="translate(224 81) rotate(-12) scale(.9 1)">
          <circle cx="10" r="65" fill="url(#pricing-edge)" stroke="#ee9658" />
          <circle r="65" fill="url(#pricing-copper)" stroke="#ffe1b6" strokeWidth="2" />
          <circle r="57" stroke="#8c3919" strokeWidth="2" />
          <circle r="55" stroke="#ffe0b8" strokeWidth="1.5" />
          <circle r="60" stroke="#ffedc7" strokeDasharray="1 5" strokeWidth="2.5" />
          <use href="#pricing-rupee" stroke="#ffdda6" />
          <use href="#pricing-rupee" y="-2" stroke="#69280f" />
        </g>
      </g>
    </svg>
  );
}
