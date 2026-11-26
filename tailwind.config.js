module.exports = {
  darkMode: 'class',
  content: ['./src/renderer/index.html', './src/renderer/src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        clay: {
          DEFAULT: '#d97757',
          hover: '#cc5a36',
        },
      },
      fontFamily: {
        sans: [
          'AnthropicSans',
          'Inter',
          'system-ui',
          '-apple-system',
          'BlinkMacSystemFont',
          'Segoe UI',
          'PingFang SC',
          'sans-serif',
        ],
        mono: [
          'JetBrains Mono',
          'ui-monospace',
          'SF Mono',
          'Menlo',
          'monospace',
        ],
      },
      borderRadius: {
        'md': 'var(--radius-md, 6px)',
        'lg': 'var(--radius-lg, 8px)',
        'panel': 'var(--cds-panel-radius, 10px)',
        'xl': 'var(--radius-xl, 12px)',
      },
      boxShadow: {
        'md': 'var(--cds-shadow-md)',
        'panel': 'var(--cds-panel-shadow)',
      },
    },
  },
  plugins: [],
};
