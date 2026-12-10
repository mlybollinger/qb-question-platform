/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./src/**/*.{js,jsx,ts,tsx}",
    
  ],
  corePlugins: {
    preflight: false,
  },

  theme: {
    extend: {
      colors: {
        // existing design system colors
        "primary-dim": "var(--desaturated-primary)",
        "primary-dark": "var(--dark-color)",
        "primary-light": "var(--light-color)",
        ink: "var(--text-color)",
        "ink-subtle": "var(--subtitle-color)",
        "ink-subtle-dark": "var(--subtitle-color-dark)",
        "ink-faint": "var(--light-font-color)",
        stroke: "var(--line-color)",
        "stroke-light": "var(--light-line-color)",
        canvas: "var(--light-background)",
        page: "var(--page-background)",
        danger: "var(--red)",
        "danger-bg": "var(--red-light)",
        "danger-border": "var(--red-light-border)",
        "danger-dark": "var(--red-dark)",
        annotation: "var(--annotation-color)",
        claim: "var(--claim-background)",
        "claim-hover": "var(--claim-background-hover)",
        "claim-ink": "var(--claim-ink)",
        "status-yellow": "var(--light-yellow)",
        "status-red": "var(--light-red)",
        "status-blue": "var(--light-blue)",
        "status-green": "var(--light-green)",
        subtitle: "var(--subtitle-color)",
        // shadcn/ui colors
        background: "hsl(var(--background))",
        foreground: "hsl(var(--foreground))",
        card: {
          DEFAULT: "hsl(var(--card))",
          foreground: "hsl(var(--card-foreground))",
        },
        popover: {
          DEFAULT: "hsl(var(--popover))",
          foreground: "hsl(var(--popover-foreground))",
        },
        primary: {
          DEFAULT: "hsl(var(--primary))",
          foreground: "hsl(var(--primary-foreground))",
        },
        secondary: {
          DEFAULT: "hsl(var(--secondary))",
          foreground: "hsl(var(--secondary-foreground))",
        },
        muted: {
          DEFAULT: "hsl(var(--muted))",
          foreground: "hsl(var(--muted-foreground))",
        },
        accent: {
          DEFAULT: "hsl(var(--accent))",
          foreground: "hsl(var(--accent-foreground))",
        },
        destructive: {
          DEFAULT: "hsl(var(--destructive))",
          foreground: "hsl(var(--destructive-foreground))",
        },
        border: "hsl(var(--border))",
        input: "hsl(var(--input))",
        ring: "hsl(var(--ring))",
      },
      borderRadius: {
        lg: "var(--radius-lg)",
        md: "var(--radius-md)",
        sm: "var(--radius-sm)",
        xl: "var(--radius-xl)",
      },
      fontFamily: {
        heading: ["var(--heading-font)"],
        body: ["var(--body-font)"],
        "dm-sans": ['"DM Sans"', "sans-serif"],
        inter: ["Inter", "sans-serif"],
      },
    },
  },
  plugins: [],
};
