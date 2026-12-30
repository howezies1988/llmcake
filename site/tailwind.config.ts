import type { Config } from "tailwindcss";

export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    container: {
      center: true,
      padding: {
        DEFAULT: "1.25rem",
        sm: "1.5rem",
        lg: "2.5rem",
        xl: "3.5rem",
      },
      screens: {
        "2xl": "1280px",
      },
    },
    extend: {
      fontFamily: {
        display: [
          '"Pixelify Sans"',
          "ui-rounded",
          '"SF Pro Rounded"',
          '"Trebuchet MS"',
          "system-ui",
          "sans-serif",
        ],
        arcade: ['"Press Start 2P"', "ui-monospace", "monospace"],
        sans: [
          '"Pixelify Sans"',
          '"SF Pro Text"',
          "system-ui",
          "-apple-system",
          '"Segoe UI"',
          "Roboto",
          "sans-serif",
        ],
        mono: [
          "ui-monospace",
          '"SF Mono"',
          "Menlo",
          "Monaco",
          "Consolas",
          "monospace",
        ],
      },
      colors: {
        cream: "#F6EBD4",
        tile: "#241833",
        frosting: "#FF3DB5",
        arcade: "#3CE0FF",
        candle: "#FFD24A",
        cocoa: "#12081C",
        mint: "#7ADFFF",
        berry: "#FF3DB5",
        crust: "#FFD24A",
        lavender: "#C9B6FF",
      },
      boxShadow: {
        toy: "4px 4px 0px #2A1B2E",
        "toy-sm": "3px 3px 0px #2A1B2E",
        "toy-press": "1px 1px 0px #2A1B2E",
        "toy-lift": "6px 6px 0px #2A1B2E",
      },
      borderWidth: {
        3: "2.5px",
      },
      borderRadius: {
        voxel: "14px",
      },
    },
  },
  plugins: [],
} satisfies Config;
