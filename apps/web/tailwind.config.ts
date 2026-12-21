import type { Config } from "tailwindcss";

export default {
  darkMode: ["class"],
  content: [
    "./pages/**/*.{ts,tsx}",
    "./components/**/*.{ts,tsx}",
    "./app/**/*.{ts,tsx}",
    "./src/**/*.{ts,tsx}",
    "./apps/web/pages/**/*.{ts,tsx}",
    "./apps/web/components/**/*.{ts,tsx}",
    "./apps/web/app/**/*.{ts,tsx}",
    "./apps/web/src/**/*.{ts,tsx}",
    "./apps/web/index.html",
    "./index.html",
  ],
  prefix: "",
  theme: {
    container: {
      center: true,
      padding: "2rem",
      screens: {
        "2xl": "1400px",
      },
    },
    extend: {
      fontFamily: {
        sans: ['"Archivo Variable"', "Archivo", "ui-sans-serif", "system-ui", "sans-serif"],
        display: ['"Archivo Variable"', "Archivo", "ui-sans-serif", "system-ui", "sans-serif"],
        mono: ['"Martian Mono Variable"', "ui-monospace", "SFMono-Regular", "Menlo", "monospace"],
      },
      fontSize: {
        "2xs": ["0.6875rem", { lineHeight: "1rem" }],
      },
      colors: {
        border: "hsl(var(--border))",
        input: "hsl(var(--input))",
        ring: "hsl(var(--ring))",
        background: "hsl(var(--background))",
        foreground: "hsl(var(--foreground))",
        primary: {
          DEFAULT: "hsl(var(--primary))",
          foreground: "hsl(var(--primary-foreground))",
        },
        secondary: {
          DEFAULT: "hsl(var(--secondary))",
          foreground: "hsl(var(--secondary-foreground))",
        },
        destructive: {
          DEFAULT: "hsl(var(--destructive))",
          foreground: "hsl(var(--destructive-foreground))",
        },
        muted: {
          DEFAULT: "hsl(var(--muted))",
          foreground: "hsl(var(--muted-foreground))",
        },
        accent: {
          DEFAULT: "hsl(var(--accent))",
          foreground: "hsl(var(--accent-foreground))",
        },
        popover: {
          DEFAULT: "hsl(var(--popover))",
          foreground: "hsl(var(--popover-foreground))",
        },
        card: {
          DEFAULT: "hsl(var(--card))",
          foreground: "hsl(var(--card-foreground))",
        },
        "line-strong": "hsl(var(--line-strong))",
        redline: "hsl(var(--redline))",
        hold: "hsl(var(--hold))",
        "hold-mark": "hsl(var(--hold-mark))",
        approved: "hsl(var(--approved))",
        note: "hsl(var(--note))",
        highlight: "hsl(var(--highlight))",
        sidebar: {
          DEFAULT: "hsl(var(--sidebar-background))",
          foreground: "hsl(var(--sidebar-foreground))",
          primary: "hsl(var(--sidebar-primary))",
          "primary-foreground": "hsl(var(--sidebar-primary-foreground))",
          accent: "hsl(var(--sidebar-accent))",
          "accent-foreground": "hsl(var(--sidebar-accent-foreground))",
          border: "hsl(var(--sidebar-border))",
          ring: "hsl(var(--sidebar-ring))",
        },
      },
      borderRadius: {
        lg: "calc(var(--radius) + 2px)",
        md: "var(--radius)",
        sm: "var(--radius)",
      },
      transitionTimingFunction: {
        out: "cubic-bezier(0.16, 1, 0.3, 1)",
      },
      keyframes: {
        "accordion-down": {
          from: { height: "0" },
          to: { height: "var(--radix-accordion-content-height)" },
        },
        "accordion-up": {
          from: { height: "var(--radix-accordion-content-height)" },
          to: { height: "0" },
        },
        "flow-dash": {
          to: { strokeDashoffset: "-20" },
        },
        "draw-line": {
          from: { strokeDashoffset: "var(--len, 400)" },
          to: { strokeDashoffset: "0" },
        },
        "toast-in": {
          from: { opacity: "0", transform: "translateY(16px) scale(0.97)", filter: "blur(2px)" },
          to: { opacity: "1", transform: "translateY(0) scale(1)", filter: "blur(0)" },
        },
        "toast-out": {
          to: { opacity: "0", transform: "translateY(16px) scale(0.97)", filter: "blur(2px)" },
        },
        "sheet-in": {
          from: { opacity: "0", clipPath: "inset(0 0 100% 0)" },
          to: { opacity: "1", clipPath: "inset(0 0 0 0)" },
        },
      },
      animation: {
        "accordion-down": "accordion-down 0.2s ease-out",
        "accordion-up": "accordion-up 0.2s ease-out",
        "flow-dash": "flow-dash 1s linear infinite",
        "draw-line": "draw-line 0.9s cubic-bezier(0.16, 1, 0.3, 1) both",
        "sheet-in": "sheet-in 0.5s cubic-bezier(0.16, 1, 0.3, 1) both",
        "toast-in": "toast-in 350ms cubic-bezier(0.22, 1, 0.36, 1) both",
        "toast-out": "toast-out 250ms cubic-bezier(0.22, 1, 0.36, 1) both",
      },
    },
  },
  plugins: [require("tailwindcss-animate")],
} satisfies Config;
