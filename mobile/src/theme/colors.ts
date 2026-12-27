export const Colors = {
  primary: "#0F766E",
  primaryLight: "#CCFBF1",
  primaryDark: "#115E59",
  accent: "#2563EB",
  background: "#F8FAFC",
  surface: "#FFFFFF",
  surfaceSubtle: "#F1F5F9",
  border: "#E2E8F0",
  text: "#0F172A",
  textSecondary: "#475569",
  textMuted: "#64748B",
  success: "#15803D",
  successBg: "#DCFCE7",
  warning: "#B45309",
  warningBg: "#FEF3C7",
  danger: "#B91C1C",
  dangerBg: "#FEE2E2",
  info: "#1D4ED8",
  infoBg: "#DBEAFE",
};

export const PriorityColors: Record<string, { bg: string; text: string }> = {
  urgent: { bg: "#FEE2E2", text: "#991B1B" },
  high: { bg: "#FFEDD5", text: "#9A3412" },
  medium: { bg: "#FEF3C7", text: "#92400E" },
  low: { bg: "#E0F2FE", text: "#075985" },
};

export const StatusColors: Record<string, { bg: string; text: string }> = {
  planned: { bg: "#DBEAFE", text: "#1E40AF" },
  in_progress: { bg: "#EDE9FE", text: "#5B21B6" },
  completed: { bg: "#DCFCE7", text: "#166534" },
  partially_completed: { bg: "#FEF3C7", text: "#92400E" },
  missed: { bg: "#FEE2E2", text: "#991B1B" },
  skipped: { bg: "#F1F5F9", text: "#475569" },
  cancelled: { bg: "#F1F5F9", text: "#64748B" },
  no_response: { bg: "#FCE7F3", text: "#9D174D" },
};
