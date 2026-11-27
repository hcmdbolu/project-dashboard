/** @type {import('tailwindcss').Config} */
export default {
  // Scan HTML and React/TS source files for Tailwind class names
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      // Custom GSL Forest Green palette (Deep #1B4332, Medium #2D6A4F)
      colors: {
        gsl: {
          50: '#f2faf5',
          100: '#def4e6',
          200: '#bce8ce',
          500: '#40916c',
          600: '#2d6a4f',
          700: '#1b4332',
          800: '#143326',
          900: '#0d2219',
        },
      },
      // Default UI font stack prioritizing Inter
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'sans-serif'],
      },
      // Hairline card shadow for crisp, calm elevation without heavy drop-shadow clutter
      boxShadow: {
        xs: '0 1px 2px 0 rgba(15, 23, 42, 0.04)',
      },
    },
  },
  plugins: [],
};
