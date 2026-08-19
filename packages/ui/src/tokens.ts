export const tokens = {
  color: {
    canvas: "#F2EFE7",
    surface: "#FBFAF6",
    ink: "#191A16",
    inkSecondary: "#55564F",
    inkMuted: "#898A82",
    rule: "#D8D4C9",
    ruleSoft: "#E7E3DA",
    accent: "#C65338",
    accentSoft: "#F3DED6",
    danger: "#C65338",
  },
  radius: {
    sm: "8px",
    md: "10px",
    lg: "14px",
  },
  font: {
    sans: 'Satoshi, "Noto Sans SC", "PingFang SC", "Microsoft YaHei", sans-serif',
    mono: '"Geist Mono", "JetBrains Mono", ui-monospace, monospace',
  },
  motion: {
    ease: "cubic-bezier(.22, .8, .28, 1)",
    inspectorMs: 220,
  },
} as const;

export type DesignTokens = typeof tokens;
