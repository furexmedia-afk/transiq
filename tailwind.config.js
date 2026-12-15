/** @type {import('tailwindcss').Config} */
export default {
  darkMode: ['class'],
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        // Legacy staff-admin palette — aliased to theme tokens so no raw
        // palette value can leak into the UI (admin gets a colour swap only).
        navy: {
          50: 'rgb(var(--token-surface-pale) / <alpha-value>)',
          100: 'rgb(var(--token-surface-pale) / <alpha-value>)',
          200: 'rgb(var(--token-line) / <alpha-value>)',
          300: 'rgb(var(--token-line-strong) / <alpha-value>)',
          400: 'rgb(var(--token-muted) / <alpha-value>)',
          500: 'rgb(var(--token-body) / <alpha-value>)',
          600: 'rgb(var(--token-body) / <alpha-value>)',
          700: 'rgb(var(--token-ink-soft) / <alpha-value>)',
          800: 'rgb(var(--token-ink-soft) / <alpha-value>)',
          900: 'rgb(var(--token-ink) / <alpha-value>)',
          950: 'rgb(var(--token-ink-deep) / <alpha-value>)',
        },
        // ── Approved theme tokens (values live in src/index.css :root) ──────
        ink: {
          DEFAULT: 'rgb(var(--token-ink) / <alpha-value>)',
          deep: 'rgb(var(--token-ink-deep) / <alpha-value>)',
          soft: 'rgb(var(--token-ink-soft) / <alpha-value>)',
        },
        body: 'rgb(var(--token-body) / <alpha-value>)',
        muted: 'rgb(var(--token-muted) / <alpha-value>)',
        surface: {
          DEFAULT: 'rgb(var(--token-surface) / <alpha-value>)',
          pale: 'rgb(var(--token-surface-pale) / <alpha-value>)',
        },
        line: {
          DEFAULT: 'rgb(var(--token-line) / <alpha-value>)',
          strong: 'rgb(var(--token-line-strong) / <alpha-value>)',
        },
        brand: {
          DEFAULT: 'rgb(var(--token-brand) / <alpha-value>)',
          dark: 'rgb(var(--token-brand-dark) / <alpha-value>)',
          soft: 'rgb(var(--token-brand-soft) / <alpha-value>)',
          line: 'rgb(var(--token-brand-line) / <alpha-value>)',
          50: 'rgb(var(--token-brand-soft) / <alpha-value>)',
          100: 'rgb(var(--token-brand-line) / <alpha-value>)',
          200: '#fac5be',
          300: '#f78575',
          400: '#f4523c',
          500: 'rgb(var(--token-brand) / <alpha-value>)',
          600: 'rgb(var(--token-brand-dark) / <alpha-value>)',
          700: '#c82b18',
        },
        success: {
          DEFAULT: 'rgb(var(--token-success) / <alpha-value>)',
          ink: 'rgb(var(--token-success-ink) / <alpha-value>)',
          soft: 'rgb(var(--token-success-soft) / <alpha-value>)',
          line: 'rgb(var(--token-success-line) / <alpha-value>)',
        },
        warning: {
          DEFAULT: 'rgb(var(--token-warning) / <alpha-value>)',
          ink: 'rgb(var(--token-warning-ink) / <alpha-value>)',
          soft: 'rgb(var(--token-warning-soft) / <alpha-value>)',
          line: 'rgb(var(--token-warning-line) / <alpha-value>)',
        },
        danger: {
          DEFAULT: 'rgb(var(--token-danger) / <alpha-value>)',
          ink: 'rgb(var(--token-danger-ink) / <alpha-value>)',
          soft: 'rgb(var(--token-danger-soft) / <alpha-value>)',
          line: 'rgb(var(--token-danger-line) / <alpha-value>)',
        },
        signal: 'rgb(var(--token-signal) / <alpha-value>)',
        // shadcn/ui semantic tokens (mapped to HSL CSS variables in index.css)
        border: 'hsl(var(--border))',
        input: 'hsl(var(--input))',
        ring: 'hsl(var(--ring))',
        background: 'hsl(var(--background))',
        foreground: 'hsl(var(--foreground))',
        destructive: {
          DEFAULT: 'hsl(var(--destructive))',
          foreground: 'hsl(var(--destructive-foreground))',
        },
        accent: {
          DEFAULT: 'hsl(var(--accent))',
          foreground: 'hsl(var(--accent-foreground))',
        },
        primary: {
          DEFAULT: 'hsl(var(--primary))',
          foreground: 'hsl(var(--primary-foreground))',
        },
        secondary: {
          DEFAULT: 'hsl(var(--secondary))',
          foreground: 'hsl(var(--secondary-foreground))',
        },
        card: {
          DEFAULT: 'hsl(var(--card))',
          foreground: 'hsl(var(--card-foreground))',
        },
        popover: {
          DEFAULT: 'hsl(var(--popover))',
          foreground: 'hsl(var(--popover-foreground))',
        },
      },
      borderRadius: {
        lg: 'var(--radius)',
        md: 'calc(var(--radius) - 2px)',
        sm: 'calc(var(--radius) - 4px)',
      },
      fontFamily: {
        // Public site fonts (Stack Sans Notch display + Inter body)
        display: ['"Stack Sans Notch"', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        sans: ['Inter', ...['system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'Helvetica Neue', 'Arial', 'sans-serif']],
      },
      boxShadow: {
        card: '0 1px 2px rgba(6, 15, 29, 0.06), 0 8px 24px -12px rgba(6, 15, 29, 0.25)',
        lift: '0 2px 4px rgba(6, 15, 29, 0.08), 0 16px 40px -16px rgba(6, 15, 29, 0.45)',
      },
    },
  },
  plugins: [],
}
