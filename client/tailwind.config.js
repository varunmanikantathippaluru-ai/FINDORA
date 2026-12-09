/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
        display: ['Plus Jakarta Sans', 'Inter', 'system-ui', 'sans-serif'],
        mono: ['JetBrains Mono', 'monospace'],
      },
      colors: {
        canvas: '#0B1020',
        sidebar: '#0A0F1C',
        surface: {
          1: '#121A2B',
          2: '#192438',
          3: '#213049',
        },
        teal: {
          brand: '#54D6C7',
        },
        periwinkle: {
          brand: '#7298FF',
        },
        navy: {
          950: '#070B16',
          900: '#0B1020',
          800: '#121A2B',
          700: '#192438',
          600: '#24334F',
        },
      },
      boxShadow: {
        card: '0 10px 30px -12px rgba(4, 8, 20, 0.55)',
        glow: '0 0 24px -6px rgba(84, 214, 199, 0.25)',
      },
      animation: {
        'fade-in': 'fadeIn 0.22s cubic-bezier(0.16, 1, 0.3, 1) both',
        'slide-up': 'slideUp 0.26s cubic-bezier(0.16, 1, 0.3, 1) both',
        'scale-in': 'scaleIn 0.2s cubic-bezier(0.16, 1, 0.3, 1) both',
      },
      keyframes: {
        fadeIn: {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' },
        },
        slideUp: {
          '0%': { opacity: '0', transform: 'translateY(10px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        scaleIn: {
          '0%': { opacity: '0', transform: 'scale(0.97)' },
          '100%': { opacity: '1', transform: 'scale(1)' },
        },
      },
    },
  },
  plugins: [],
};
