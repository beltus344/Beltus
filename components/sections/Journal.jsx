import styles from './PublicHero.module.css';

export default function Journal() {
  return (
    <svg className={styles.illustration} viewBox="0 0 520 360" aria-hidden="true" fill="none">
      <defs>
        <linearGradient id="cover" x1="0" y1="0" x2=".75" y2="1">
          <stop stopColor="#ffd6ae"/><stop offset="1" stopColor="#fa7842"/>
        </linearGradient>
        <linearGradient id="paper" x1="0" y1="0" x2=".75" y2="1">
          <stop stopColor="#fffaf3"/><stop offset="1" stopColor="#ffdabc"/>
        </linearGradient>
      </defs>
      <circle cx="256" cy="180" r="166" stroke="#f67e3c" strokeOpacity=".28"/>
      <circle cx="256" cy="180" r="143" stroke="#ffbc82" strokeOpacity=".47" strokeDasharray="2 8"/>
      <g transform="rotate(13 279 184)">
        <rect x="190" y="57" width="214" height="263" rx="20" fill="#9d3e17" stroke="#ff8a4e"/>
        {Array.from({length:10}, (_,i) => <path key={i} d={`M211 ${85 + i*20}h165`} stroke="#ffae72" strokeWidth="3"/>)}
      </g>
      <g className={styles.paper}>
        <g transform="rotate(-10 240 184)">
          <rect x="110" y="46" width="236" height="281" rx="20" fill="#e78f63"/>
          <rect x="110" y="39" width="236" height="281" rx="20" fill="url(#paper)" stroke="#fff8e0"/>
          <path d="M135 67h61m-61 13h40" stroke="#40251a" strokeWidth="6" strokeLinecap="round"/>
          <circle cx="313" cy="72" r="10" fill="#ff7436"/>
          <rect x="134" y="102" width="188" height="105" rx="10" fill="#251819"/>
          {Array.from({length:23}, (_,i) => <path key={i} d={`M135 ${126 + i*2}C190 ${211 - i*4} 232 ${72 + i*6} 322 ${164 - i*1.6}`} stroke="url(#cover)" strokeWidth="1.45" />)}
          <path d="M136 230h174m-174 15h112" stroke="#432119" strokeWidth="7" strokeLinecap="round"/>
          <path d="M136 269h147m-147 12h130m-130 12h84" stroke="#9e6851" strokeWidth="3" strokeLinecap="round"/>
        </g>
      </g>
      <g className={styles.pencil}>
        <g transform="translate(411 48) rotate(31)">
          <rect width="30" height="189" rx="8" fill="url(#cover)" stroke="#ffbd80"/>
          <path d="M0 23h30M0 31h30" stroke="#4e2419" strokeWidth="3"/>
          <path d="M15 34v150" stroke="#fff5cc" strokeOpacity=".6" strokeWidth="4"/>
          <path d="M0 185h30l-15 37z" fill="#ffe2c8"/><path d="M10 210h10l-5 12z" fill="#4b251a"/>
        </g>
      </g>
    </svg>
  );
}
