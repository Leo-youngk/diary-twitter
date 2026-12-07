/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  // Touch devices keep :hover after a tap, which left buttons stuck in their
  // hover colour on iOS.
  future: { hoverOnlyWhenSupported: true },
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        'x-blue': 'rgb(var(--color-x-blue) / <alpha-value>)',
        'x-blue-hover': 'rgb(var(--color-x-blue-hover) / <alpha-value>)',
        'x-dark': 'rgb(var(--rgb-x-dark) / <alpha-value>)',
        'x-darker': 'rgb(var(--rgb-x-darker) / <alpha-value>)',
        'x-fg': 'rgb(var(--rgb-x-fg) / <alpha-value>)',
        'x-gray': 'rgb(var(--color-x-gray) / <alpha-value>)',
        'x-gray-light': '#eff3f4',
        'x-border': 'rgb(var(--rgb-x-border) / <alpha-value>)',
        'x-hover': 'rgb(var(--rgb-x-hover) / <alpha-value>)',
        'x-search': 'rgb(var(--rgb-x-search) / <alpha-value>)',
        'x-search-hover': '#d7dadc',
        'x-danger': '#f4212e',
        'x-green': '#00ba7c',
        'x-repost': '#00ba7c',
      },
    },
  },
  plugins: [],
};
