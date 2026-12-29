import styles from './PublicHero.module.css';

// A stylised riverfront, drawn as a pair of cantilevers sharing a central span.
export default function Kolkata() {
  return (
    <svg className={styles.illustration} viewBox="0 0 540 380" fill="none" aria-hidden="true">
      <defs>
        <radialGradient id="sunset">
          <stop stopColor="#ffb676" />
          <stop offset=".6" stopColor="#d25528" stopOpacity=".45" />
          <stop offset="1" stopColor="#df4b24" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="sun" x1="0" y1="0" x2="0" y2="1">
          <stop stopColor="#fff1cb" /><stop offset="1" stopColor="#ff621b" />
        </linearGradient>
        <linearGradient id="steel" x1="0" y1="0" x2="0" y2="1" gradientUnits="objectBoundingBox">
          <stop stopColor="#ffe1b8" /><stop offset="1" stopColor="#ee7f40" />
        </linearGradient>
        <g id="half" strokeLinejoin="round">
          <path d="M12 245 110 98l125 76h35v21H156l-26 50H92l-34-50-46 50Z" fill="#271515" fillOpacity=".72" stroke="url(#steel)" strokeWidth="3"/>
          <path d="M12 245 110 128l125 67M110 98l-18 147m18-147 20 147M92 245l35-40-25-34 13-22m15 96-34-40 23-34-13-22m-48 46 38 10m26 0 34-10" stroke="#f89b58" strokeWidth="2"/>
          <path d="m26 224 10-8-1-16 16-1 1-25 19 2 2-22 17 1 3-31 14 4 7-27 16 37 15-17 13 33 18-13 10 28 18-11 10 26 21-10 8 21 18-21 9 21" stroke="#ffc78d" strokeWidth="1.35"/>
          {[57,76,144,164,184,204,224,244,264].map((x) => (
            <path key={x} d={`M${x} ${x < 100 ? 249 - x : Math.min(195, 128 + (x - 110) * .54)}V245`} stroke="#ffc085" strokeWidth="1" />
          ))}
          <path d="M105 99V85h10v14m-14 0h18M80 251h62l6 28H74z" fill="#3e211d" stroke="#f48044" strokeWidth="2"/>
        </g>
      </defs>
      <ellipse cx="270" cy="194" rx="266" ry="190" fill="url(#sunset)" />
      <g stroke="#ffa269" strokeOpacity=".29">
        <circle cx="270" cy="188" r="161" /><circle cx="270" cy="188" r="145" strokeDasharray="2 7" />
      </g>
      <circle cx="270" cy="188" r="117" fill="url(#sun)" />
      <g className={styles.birds} stroke="#38180d" strokeWidth="2.3" strokeLinecap="round">
        <path d="M236 108q8-2 15 6 3-10 14-12m6 25q9-1 13 5 6-9 13-9m1-25q6-1 10 4 4-6 10-7" />
      </g>
      <g fill="#432325">
        {Array.from({ length: 40 }, (_, i) => {
          const h = 18 + i * i * 3 % 41;
          return <rect key={i} x={i * 12 + 30} y={280 - h} width={9 + i % 5} height={h} />;
        })}
      </g>
      <use href="#half" /><use href="#half" transform="translate(540) scale(-1 1)" />
      <path d="M5 246h530" stroke="#ffe1ba" strokeWidth="4" />
      <path d="M5 251h530" stroke="#df6831" strokeWidth="5" />
      <path d="M6 280h528" stroke="#f78241" strokeWidth="2" />
      <g className={styles.water} strokeLinecap="round">
        {Array.from({ length: 28 }, (_, i) => {
          const x = 270 + (i * 143 % 290 - 145) * (1.6 - i / 24);
          return <path key={i} d={`M${x - 26} ${286 + i * 2.7}h${18 + i * 31 % 60}`} stroke={i % 2 ? '#ffc795' : '#ff7942'} opacity={.85 - i / 40} strokeWidth={i % 3 + 1} />;
        })}
      </g>
    </svg>
  );
}
