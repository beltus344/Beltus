import styles from './Blog.module.css';

export default function BlogIllustration() {
  return (
    <svg className={styles.art} viewBox="0 0 460 260" aria-hidden="true" focusable="false"
      fill="none" strokeLinecap="round" strokeLinejoin="round">
      <defs>
        <radialGradient id="blog-glow">
          <stop stopColor="#ffab6a" stopOpacity=".66" />
          <stop offset="1" stopColor="#ee682a" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="blog-copper">
          <stop stopColor="#ae451b" />
          <stop offset=".18" stopColor="#ffad71" />
          <stop offset=".34" stopColor="#fff1cd" />
          <stop offset=".58" stopColor="#fc914d" />
          <stop offset=".86" stopColor="#a33713" />
          <stop offset="1" stopColor="#ffc18b" />
        </linearGradient>
        <linearGradient id="blog-page" x2="1" y2=".3">
          <stop stopColor="#462525" />
          <stop offset=".57" stopColor="#75402b" />
          <stop offset=".9" stopColor="#522c21" />
          <stop offset="1" stopColor="#241619" />
        </linearGradient>
        <g id="blog-leaf">
          <path d="M220 94Q161 64 86 68L40 199Q38 207 48 206Q142 198 205 232H220"
            fill="#2c1716" stroke="#e57c40" strokeWidth="2" />
          <path d="M220 93Q159 59 91 65L50 199Q142 189 210 224H220"
            fill="#a54f2a" stroke="#ffbd86" />
          <path d="M55 195Q144 184 215 220M58 190Q150 179 217 215" stroke="#ffb376" />
          <path d="M220 83Q168 43 99 58L61 185Q155 170 220 210Z"
            fill="url(#blog-page)" stroke="#ffbf8c" strokeWidth="2" />
          <path d="M211 84Q166 54 105 64L71 177Q148 165 211 198" stroke="#ffbd89" opacity=".34" />
        </g>
      </defs>

      <ellipse cx="223" cy="132" rx="222" ry="126" fill="url(#blog-glow)" opacity=".55" />
      <ellipse cx="220" cy="232" rx="158" ry="17" fill="url(#blog-glow)" opacity=".44" />
      <use href="#blog-leaf" />
      <use href="#blog-leaf" transform="translate(440 0) scale(-1 1)" />
      <path d="M205 232Q220 238 235 232L230 224Q220 227 210 224Z" fill="url(#blog-copper)" />
      <path d="M115 179L104 224L121 214L131 224L139 179Z" fill="#f17936" stroke="#ffc994" />

      <g stroke="#ffbf8d">
        <path d="M111 79Q161 75 197 95L194 130Q150 111 99 116Z" fill="#321b1a" />
        <path d="M99 116L129 94L146 110L164 101L194 130Q150 111 99 116Z" fill="#d46530" />
        <circle cx="148" cy="93" r="6" fill="#ffc494" />
        <path d="M96 132Q149 128 192 146M92 147Q146 143 191 161M88 161Q123 158 155 165"
          strokeWidth="3.5" />
        <path d="M244 99Q278 80 322 83" strokeWidth="7" />
        <path d="M245 119Q281 100 334 103M247 136Q284 118 339 120M249 153Q287 135 343 137"
          strokeWidth="3.5" opacity=".72" />
      </g>

      <path className={styles.ink} d="M250 170l67-10" stroke="#ffdfb1" strokeWidth="4"
        pathLength="1" strokeDasharray="1" />
      <g className={styles.pen}>
        <circle cx="317" cy="160" r="20" fill="url(#blog-glow)" />
        <g transform="translate(317 160) rotate(40)" fill="url(#blog-copper)" stroke="#ffca91">
          <path d="M0 0L-12-22L-8-37H8L12-22Z" />
          <path d="M0 0V-17" stroke="#562613" strokeWidth="1.6" />
          <circle cy="-17" r="2.5" fill="#562613" stroke="none" />
          <path d="M-10-35L-14-133Q-14-153 0-153Q14-153 14-133L10-35Z" />
          <path d="M-12-36L-13-56H13L12-36Z" fill="#351c19" />
          <path d="M-13-52H13M-13-40H13M-14-129H14" strokeWidth="3" />
          <path d="M-8-130V-89Q-8-83-4-83V-130" stroke="#90401f" />
        </g>
      </g>
    </svg>
  );
}
