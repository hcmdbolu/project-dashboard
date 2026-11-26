/** @type {import('tailwindcss').Config} */
export default {
  // Scan HTML and React/TS source files for Tailwind class names
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      // Custom GSL Forest Green palette (Deep #1B4332, Medium #2D6A4F)
      colors: {
        gsl: {
          50: '#f0fdf4',
          100: '#dcfce7',
          200: '#bbf7d0',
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
    },
  },
  plugins: [],
};
