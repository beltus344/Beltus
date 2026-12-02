/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./app/**/*.{js,jsx}', './components/**/*.{js,jsx}', './data/**/*.js', './lib/**/*.js'],
  theme: {
    extend: {
      colors: {
        ink: {
          950: '#04050A',
          900: '#070912',
          800: '#0A0E1A',
          700: '#0E1424',
          600: '#141B2E',
        },
        electric: {
          50: '#FFF4EC',
          100: '#FFE4D2',
          200: '#FFC9A8',
          300: '#F8AE82',
          400: '#EF9561',
          500: '#E8834E',
          600: '#D96D3A',
          700: '#B9552B',
          800: '#914222',
          900: '#71351F',
        },
        violet: {
          300: '#F9C5A6',
          400: '#F2A779',
          500: '#E8834E',
          600: '#D96D3A',
        },
        cyan: {
          300: '#FFD3B8',
          400: '#F5AE83',
          500: '#E8834E',
        },
        mist: {
          50: '#FFFCFA',
          100: '#F8F1EC',
          200: '#EDE2D9',
          300: '#D8C9BE',
          400: '#A99A90',
          500: '#746A64',
        },
      },
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        display: ['"Plus Jakarta Sans"', 'Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        brand: ['"Avenir Next"', 'Avenir', '"Segoe UI"', 'Arial', 'sans-serif'],
      },
      fontSize: {
        '7xl': ['4.5rem', { lineHeight: '1.03', letterSpacing: '-0.03em' }],
        '8xl': ['5.75rem', { lineHeight: '1.0', letterSpacing: '-0.035em' }],
      },
      borderRadius: {
        '4xl': '2rem',
        '5xl': '2.75rem',
      },
      boxShadow: {
        glow: '0 0 0 1px rgba(232,131,78,0.22), 0 24px 70px -28px rgba(232,131,78,0.4)',
        'glow-violet': '0 0 0 1px rgba(242,167,121,0.25), 0 24px 70px -30px rgba(232,131,78,0.35)',
        card: '0 1px 0 0 rgba(255,255,255,0.06) inset, 0 30px 60px -40px rgba(4,5,10,0.8)',
        lift: '0 24px 60px -30px rgba(4,8,20,0.35)',
      },
      backgroundImage: {
        'grid-fade':
          'linear-gradient(to right, rgba(255,255,255,0.045) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.045) 1px, transparent 1px)',
      },
      keyframes: {
        float: {
          '0%,100%': { transform: 'translateY(0px)' },
          '50%': { transform: 'translateY(-14px)' },
        },
        floatSlow: {
          '0%,100%': { transform: 'translate3d(0,0,0)' },
          '50%': { transform: 'translate3d(0,-22px,0)' },
        },
        shimmer: {
          '0%': { backgroundPosition: '-200% 0' },
          '100%': { backgroundPosition: '200% 0' },
        },
        pulseRing: {
          '0%': { transform: 'scale(0.85)', opacity: '0.6' },
          '70%': { transform: 'scale(1.6)', opacity: '0' },
          '100%': { transform: 'scale(1.6)', opacity: '0' },
        },
        marquee: {
          '0%': { transform: 'translateX(0)' },
          '100%': { transform: 'translateX(-50%)' },
        },
        dash: {
          to: { strokeDashoffset: '-1000' },
        },
        gridMove: {
          '0%': { backgroundPosition: '0 0' },
          '100%': { backgroundPosition: '60px 60px' },
        },
      },
      animation: {
        float: 'float 7s ease-in-out infinite',
        'float-slow': 'floatSlow 11s ease-in-out infinite',
        shimmer: 'shimmer 2.6s linear infinite',
        'pulse-ring': 'pulseRing 3.2s ease-out infinite',
        marquee: 'marquee 38s linear infinite',
        dash: 'dash 12s linear infinite',
        'grid-move': 'gridMove 18s linear infinite',
      },
      transitionTimingFunction: {
        premium: 'cubic-bezier(0.22, 1, 0.36, 1)',
      },
      opacity: Object.fromEntries(
        Array.from({ length: 101 }, (_, i) => [i, String(i / 100)])
      ),
    },
  },
  plugins: [],
};
