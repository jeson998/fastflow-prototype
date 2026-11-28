export type ThemeMode = "light" | "dark";

export interface ThemeColorTokens {
  bgRail: string;
  bgCanvas: string;
  bgSurface: string;
  bgRaised: string;
  inkPrimary: string;
  inkSecondary: string;
  inkMuted: string;
  borderSubtle: string;
  borderStrong: string;
  accent: string;
  accentSoft: string;
  ctaBg: string;
  ctaInk: string;
  positive: string;
  negative: string;
  warning: string;
}

export const themeTokens: Record<ThemeMode, ThemeColorTokens> = {
  light: {
    bgRail: "#EAE6DC",
    bgCanvas: "#F2EFE7",
    bgSurface: "#FBFAF6",
    bgRaised: "#E7E3D8",
    inkPrimary: "#191A16",
    inkSecondary: "#4F5049",
    inkMuted: "#68665E",
    borderSubtle: "rgba(25, 26, 22, 0.08)",
    borderStrong: "rgba(25, 26, 22, 0.16)",
    accent: "#B8472E",
    accentSoft: "rgba(184, 71, 46, 0.10)",
    ctaBg: "#191A16",
    ctaInk: "#FBFAF6",
    positive: "#16794B",
    negative: "#C43B2B",
    warning: "#9A6112",
  },
  dark: {
    bgRail: "#111110",
    bgCanvas: "#161615",
    bgSurface: "#1F1F1D",
    bgRaised: "#282825",
    inkPrimary: "#EFECE6",
    inkSecondary: "#B4B1A8",
    inkMuted: "#8E8C84",
    borderSubtle: "rgba(239, 236, 230, 0.08)",
    borderStrong: "rgba(239, 236, 230, 0.16)",
    accent: "#E06A4E",
    accentSoft: "rgba(224, 106, 78, 0.14)",
    ctaBg: "#EFECE6",
    ctaInk: "#161615",
    positive: "#4CC38A",
    negative: "#E56353",
    warning: "#D9A043",
  },
} as const;

export const tokens = {
  color: {
    ...themeTokens.light,
    canvas: themeTokens.light.bgCanvas,
    surface: themeTokens.light.bgSurface,
    ink: themeTokens.light.inkPrimary,
    danger: themeTokens.light.negative,
  },
  themes: themeTokens,
  space: {
    1: "4px",
    2: "8px",
    3: "12px",
    4: "16px",
    5: "20px",
    6: "24px",
    8: "32px",
    10: "40px",
    12: "48px",
  },
  radius: {
    xs: "4px",
    sm: "8px",
    md: "12px",
    lg: "16px",
    pill: "9999px",
  },
  font: {
    sans: '"Geist", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei UI", "Noto Sans SC", system-ui, -apple-system, sans-serif',
    mono: '"Geist Mono", "JetBrains Mono", "Cascadia Mono", ui-monospace, SFMono-Regular, Menlo, monospace',
  },
  motion: {
    ease: "cubic-bezier(0.22, 1, 0.36, 1)",
    fastMs: 140,
    overlayMs: 180,
    inspectorMs: 220,
  },
} as const;

export type DesignTokens = typeof tokens;
