/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  // The UI is dark only. index.html sets class="dark" so every dark: variant applies.
  darkMode: "class",
  theme: {
    extend: {
      colors: {
        // Deep blue-black "ink" instead of Tailwind's default grey-blue slate.
        slate: {
          50: "#f3f5ff", 100: "#e4e8fb", 200: "#c9d0ee", 300: "#a3acd0", 400: "#8089b0",
          500: "#7b85ad", 600: "#4a5276", 700: "#2a3050", 800: "#181c36", 900: "#0f1226", 950: "#080a18",
        },
      },
      fontFamily: {
        mono: ["ui-monospace", "SFMono-Regular", "JetBrains Mono", "Menlo", "Consolas", "monospace"],
      },
      boxShadow: {
        glow: "0 0 24px -4px rgba(129, 140, 248, 0.55)",
        "glow-sm": "0 0 14px -3px rgba(129, 140, 248, 0.5)",
      },
      keyframes: {
        pulseRing: { "0%": { boxShadow: "0 0 0 0 rgba(52,211,153,.6)" }, "100%": { boxShadow: "0 0 0 8px rgba(52,211,153,0)" } },
        rise: { from: { opacity: 0, transform: "translateY(6px)" }, to: { opacity: 1, transform: "none" } },
      },
      animation: { "pulse-ring": "pulseRing 1.8s ease-out infinite", rise: "rise .35s ease-out both" },
    },
  },
  plugins: [],
};
