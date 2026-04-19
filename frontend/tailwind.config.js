/** @type {import('tailwindcss').Config} */
export default {
  darkMode: ["class"],
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        display: ["Orbitron", "system-ui", "sans-serif"],
        sans: ["Inter", "system-ui", "sans-serif"],
      },
      colors: {
        cyber: {
          bg: "#0a0a0a",
          cyan: "#00f0ff",
          magenta: "#ff00aa",
          violet: "#8a2be2",
          glass: "rgba(255,255,255,0.04)",
        },
      },
      boxShadow: {
        neon: "0 0 20px rgba(0, 240, 255, 0.35), 0 0 60px rgba(138, 43, 226, 0.2)",
        neonMagenta: "0 0 24px rgba(255, 0, 170, 0.45)",
      },
      keyframes: {
        scan: {
          "0%": { transform: "translateY(-100%)" },
          "100%": { transform: "translateY(100%)" },
        },
        pulseGlow: {
          "0%, 100%": { opacity: "0.55" },
          "50%": { opacity: "1" },
        },
      },
      animation: {
        scan: "scan 2.2s linear infinite",
        pulseGlow: "pulseGlow 2s ease-in-out infinite",
      },
      backgroundImage: {
        "grid-fade":
          "linear-gradient(rgba(0,240,255,0.06) 1px, transparent 1px), linear-gradient(90deg, rgba(0,240,255,0.06) 1px, transparent 1px)",
      },
    },
  },
  plugins: [],
};
