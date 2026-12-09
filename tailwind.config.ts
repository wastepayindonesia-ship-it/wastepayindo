import type { Config } from "tailwindcss";

export default {
  darkMode: "class",
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        brand: {
          50: '#ecfdf5',
          100: '#d1fae5',
          200: '#a7f3d0',
          300: '#6ee7b7',
          400: '#34d399',
          500: '#10b981',
          600: '#059669',
          700: '#047857',
          800: '#065f46',
          900: '#064e3b',
          950: '#022c22',
        },
        ocean: {
          50: '#f0fdfa',
          100: '#ccfbf1',
          500: '#14b8a6',
          700: '#0f766e',
          900: '#134e4a',
        },
        surface: {
          DEFAULT: '#ffffff',
          dim: '#f8fafc',
          dark: '#18181b',
        },
        ink: {
          DEFAULT: '#0f172a',
          muted: '#475569',
          faint: '#94a3b8',
        },
        wp: {
          primary: '#0F3D3E',
          emerald: '#047857',
          amber: '#B45309',
          rose: '#BE123C',
          dark: '#020617',
        },
        tenant: {
          primary: 'var(--brand-primary, #047857)',
          hover: 'var(--brand-primary-hover, #065f46)',
          fg: 'var(--brand-primary-fg, #ffffff)',
          accent: 'var(--brand-accent, #0c3d3a)',
        },
      },
      fontFamily: {
        display: ["var(--font-urbanist)", "var(--font-inter)", "-apple-system", "BlinkMacSystemFont", "system-ui", "sans-serif"],
        sans: ["var(--font-inter)", "-apple-system", "BlinkMacSystemFont", "system-ui", "sans-serif"],
        urbanist: ["var(--font-urbanist)", "var(--font-inter)", "sans-serif"],
        mono: ["var(--font-jetbrains)", "ui-monospace", "monospace"],
      },
      boxShadow: {
        'soft': '0 4px 20px -2px rgba(0, 0, 0, 0.05)',
        'float': '0 10px 30px -5px rgba(16, 185, 129, 0.15)',
      },
      backgroundImage: {
        'gradient-eco': 'linear-gradient(135deg, #10b981 0%, #14b8a6 100%)',
        'mesh-light': 'radial-gradient(at 40% 20%, hsla(160,100%,74%,0.15) 0px, transparent 50%), radial-gradient(at 80% 0%, hsla(189,100%,56%,0.15) 0px, transparent 50%), radial-gradient(at 0% 50%, hsla(160,100%,74%,0.15) 0px, transparent 50%)',
      }
    },
  },
  plugins: [],
} satisfies Config;
