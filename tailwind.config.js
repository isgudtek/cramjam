/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: '#1D1D1F',
        muted: '#6E6E73',
        faint: '#8E8E93',
        surface: '#F2F2F7',
        hairline: 'rgba(60,60,67,0.13)',
        accent: {
          DEFAULT: '#0071E3',
          hover: '#0062C4',
          soft: 'rgba(0,113,227,0.12)',
        },
        positive: '#248A3D',
        negative: '#D70015',
      },
      fontFamily: {
        sans: [
          '-apple-system',
          'BlinkMacSystemFont',
          '"SF Pro Text"',
          '"SF Pro Display"',
          '"Inter"',
          '"Segoe UI"',
          'system-ui',
          'sans-serif',
        ],
        display: [
          '-apple-system',
          'BlinkMacSystemFont',
          '"SF Pro Display"',
          '"SF Pro Text"',
          '"Inter"',
          '"Segoe UI"',
          'system-ui',
          'sans-serif',
        ],
      },
      boxShadow: {
        card: '0 1px 2px rgba(0,0,0,0.05), 0 6px 20px rgba(0,0,0,0.045)',
        lift: '0 2px 4px rgba(0,0,0,0.06), 0 14px 34px rgba(0,0,0,0.085)',
      },
      keyframes: {
        'shake-x': {
          '0%, 100%': { transform: 'translateX(0)' },
          '20%': { transform: 'translateX(-6px)' },
          '40%': { transform: 'translateX(6px)' },
          '60%': { transform: 'translateX(-4px)' },
          '80%': { transform: 'translateX(4px)' },
        },
        'pop-in': {
          '0%': { transform: 'scale(0.94)', opacity: '0' },
          '100%': { transform: 'scale(1)', opacity: '1' },
        },
        'bounce-up': {
          '0%': { transform: 'translateY(16px)', opacity: '0' },
          '100%': { transform: 'translateY(0)', opacity: '1' },
        },
        float: {
          '0%, 100%': { transform: 'translateY(0)' },
          '50%': { transform: 'translateY(-6px)' },
        },
        'boss-hit': {
          '0%, 100%': { transform: 'translate(0, 0) rotate(0deg)' },
          '20%': { transform: 'translate(-8px, 3px) rotate(-2deg)' },
          '40%': { transform: 'translate(8px, -3px) rotate(2deg)' },
          '60%': { transform: 'translate(-5px, 2px) rotate(-1deg)' },
          '80%': { transform: 'translate(4px, -1px) rotate(1deg)' },
        },
        'pulse-ring': {
          '0%': { boxShadow: '0 0 0 0 rgba(0,113,227,0.35)' },
          '70%': { boxShadow: '0 0 0 10px rgba(0,113,227,0)' },
          '100%': { boxShadow: '0 0 0 0 rgba(0,113,227,0)' },
        },
        'slide-up': {
          '0%': { transform: 'translateY(10px)', opacity: '0' },
          '100%': { transform: 'translateY(0)', opacity: '1' },
        },
        wiggle: {
          '0%, 100%': { transform: 'rotate(-2deg)' },
          '50%': { transform: 'rotate(2deg)' },
        },
      },
      animation: {
        'shake-x': 'shake-x 0.4s ease-in-out',
        'pop-in': 'pop-in 0.26s cubic-bezier(0.2, 0.9, 0.3, 1) both',
        'bounce-up': 'bounce-up 0.5s cubic-bezier(0.2, 0.9, 0.3, 1) both',
        float: 'float 4s ease-in-out infinite',
        'boss-hit': 'boss-hit 0.5s ease-in-out',
        'pulse-ring': 'pulse-ring 1.8s ease-out infinite',
        'slide-up': 'slide-up 0.3s cubic-bezier(0.2, 0.9, 0.3, 1) both',
        wiggle: 'wiggle 1.4s ease-in-out infinite',
      },
    },
  },
  plugins: [],
};
