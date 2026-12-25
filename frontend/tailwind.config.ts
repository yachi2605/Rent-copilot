import type { Config } from 'tailwindcss';

const config: Config = {
  darkMode: ['class'],
  content: ['./app/**/*.{ts,tsx}', './components/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          navy: 'rgb(var(--color-brand-navy) / <alpha-value>)',
          green: 'rgb(var(--color-brand-green) / <alpha-value>)',
          red: 'rgb(var(--color-brand-red) / <alpha-value>)',
          amber: 'rgb(var(--color-brand-amber) / <alpha-value>)',
          'on-dark': 'rgb(var(--color-on-dark) / <alpha-value>)',
          'on-brand': 'rgb(var(--color-on-brand) / <alpha-value>)',
          paper: 'rgb(var(--color-paper) / <alpha-value>)',
          ink: 'rgb(var(--color-ink) / <alpha-value>)',
          muted: 'rgb(var(--color-ink-muted) / <alpha-value>)',
          line: 'rgb(var(--color-rule) / <alpha-value>)',
        },
      },
      fontFamily: {
        sora: ['var(--font-heading)', 'sans-serif'],
        inter: ['var(--font-body)', 'sans-serif'],
      },
      boxShadow: {
        glow: '0 0 30px rgba(34, 197, 94, 0.25)',
      },
    },
  },
  plugins: [],
};

export default config;
