/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: ["selector", '[zaui-theme="dark"]'],
  content: ["./index.html", "./src/**/*.{js,jsx,ts,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Be Vietnam Pro"', "-apple-system", "BlinkMacSystemFont", "Segoe UI", "sans-serif"],
        mono: ["ui-monospace", "SFMono-Regular", "Menlo", "monospace"],
      },
      colors: {
        pharma: {
          50: "#EDF2FF",
          100: "#D6E2FF",
          200: "#BACBFF",
          300: "#7D9BFF",
          400: "#6E72CC",
          500: "#2b3bff",
          600: "#0201FD",
          700: "#0200CC",
          800: "#04039E",
          900: "#06086E",
        },
        surface: {
          bg: "#F3F5FB",
          card: "#FAFBFF",
          border: "#DCE1F0",
        },
        ink: {
          primary: "#121833",
          secondary: "#3E486B",
          muted: "#5A658A",
        },
      },
    },
  },
};
