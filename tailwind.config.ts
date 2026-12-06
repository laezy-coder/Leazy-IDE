import type { Config } from 'tailwindcss'

const config: Config = {
  content: ['./src/**/*.{ts,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        bg: {
          base: 'var(--bg-base)',
          panel: 'var(--bg-panel)',
          elevated: 'var(--bg-elevated)',
          hover: 'var(--bg-hover)',
          active: 'var(--bg-active)',
        },
        line: { DEFAULT: 'var(--line)', subtle: 'var(--line-subtle)' },
        fg: { DEFAULT: 'var(--fg)', muted: 'var(--fg-muted)', subtle: 'var(--fg-subtle)' },
        accent: {
          DEFAULT: 'var(--accent)',
          hover: 'var(--accent-hover)',
          fg: 'var(--accent-fg)',
          soft: 'var(--accent-soft)',
        },
        danger: 'var(--danger)',
        warn: 'var(--warn)',
        ok: 'var(--ok)',
        ring: 'var(--ring)',
        link: 'var(--link)',
        overlay: 'var(--overlay)',
        toolwindow: 'var(--tool-window-header)',
        editor: 'var(--editor-surface)',
      },
      fontFamily: {
        sans: ['var(--font-sans)', 'system-ui', 'sans-serif'],
        mono: ['var(--font-mono)', 'monospace'],
      },
      boxShadow: {
        panel: '0 1px 0 0 var(--bg-hover) inset, 0 10px 30px -18px var(--shadow-soft)',
        menu: '0 14px 36px -12px var(--shadow-soft)',
        float: '0 28px 80px -20px var(--shadow-soft)',
      },
      transitionTimingFunction: {
        out: 'cubic-bezier(0.22, 0.61, 0.36, 1)',
      },
      borderRadius: {
        card: '10px',
      },
    },
  },
  plugins: [],
}

export default config
