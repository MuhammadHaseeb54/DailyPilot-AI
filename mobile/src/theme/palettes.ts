export type ThemeMode = "light" | "dark" | "system";
export type ResolvedThemeMode = "light" | "dark";
export type ColorPaletteId = "aurora" | "sunset" | "ocean" | "berry";

export interface ThemeColors {
  primary: string;
  primaryDark: string;
  primaryLight: string;
  primarySoft: string;

  coral: string;
  coralLight: string;
  mint: string;
  mintDark: string;
  mintLight: string;
  sky: string;
  skyLight: string;
  amber: string;
  amberLight: string;
  pink: string;
  pinkLight: string;

  background: string;
  backgroundWarm: string;
  surface: string;
  surfaceElevated: string;
  surfaceSubtle: string;
  border: string;
  borderStrong: string;

  text: string;
  textSecondary: string;
  textMuted: string;

  success: string;
  successBg: string;
  warning: string;
  warningBg: string;
  danger: string;
  dangerBg: string;
  info: string;
  infoBg: string;

  // Colorful bento tint backgrounds for vibrant multi-hue cards
  bentoPurpleBg: string;
  bentoMintBg: string;
  bentoCoralBg: string;
  bentoAmberBg: string;
  bentoSkyBg: string;
  bentoPinkBg: string;
}

export interface ThemeGradients {
  pageBg: readonly [string, string, string];
  heroCard: readonly [string, string, string];
  primaryButton: readonly [string, string];
  coralCta: readonly [string, string];
  mintCta: readonly [string, string];
  amberTimer: readonly [string, string];
  aiBanner: readonly [string, string, string];
  aiOrb: readonly [string, string, string];
  warmCelebrate: readonly [string, string, string];
}

export interface PaletteMeta {
  id: ColorPaletteId;
  name: string;
  swatches: readonly [string, string, string];
}

export const PALETTE_OPTIONS: PaletteMeta[] = [
  { id: "aurora", name: "Aurora", swatches: ["#8B5CF6", "#34D399", "#FB7185"] },
  { id: "sunset", name: "Sunset", swatches: ["#FF6B6B", "#F59E0B", "#EC4899"] },
  { id: "ocean", name: "Ocean", swatches: ["#06B6D4", "#3B82F6", "#10B981"] },
  { id: "berry", name: "Berry", swatches: ["#EC4899", "#A855F7", "#FBBF24"] },
];

const PALETTE_ACCENTS: Record<
  ColorPaletteId,
  {
    primary: string;
    primaryDark: string;
    primaryLightLight: string;
    primaryLightDark: string;
    primaryBtn: readonly [string, string];
    aiBanner: readonly [string, string, string];
    aiOrb: readonly [string, string, string];
    heroLight: readonly [string, string, string];
    heroDark: readonly [string, string, string];
    pageBgLight: readonly [string, string, string];
    pageBgDark: readonly [string, string, string];
  }
> = {
  aurora: {
    primary: "#7C5CFF",
    primaryDark: "#5B3CE6",
    primaryLightLight: "#EDE9FE",
    primaryLightDark: "#2E245E",
    primaryBtn: ["#8B5CF6", "#6366F1"],
    aiBanner: ["#9333EA", "#7C5CFF", "#3B82F6"],
    aiOrb: ["#EC4899", "#8B5CF6", "#38BDF8"],
    heroLight: ["#DDD6FE", "#E0F2FE", "#FCE7F3"],
    heroDark: ["#312066", "#1E2A5E", "#3B1C4A"],
    pageBgLight: ["#E9DFFF", "#FDE8F3", "#E6FAF5"],
    pageBgDark: ["#120E29", "#181336", "#0E1A2E"],
  },
  sunset: {
    primary: "#FF6B6B",
    primaryDark: "#E1495B",
    primaryLightLight: "#FFE4E6",
    primaryLightDark: "#4C1D2D",
    primaryBtn: ["#FF7E67", "#EC4899"],
    aiBanner: ["#F97316", "#EC4899", "#8B5CF6"],
    aiOrb: ["#FBBF24", "#FF6B6B", "#EC4899"],
    heroLight: ["#FFEDD5", "#FCE7F3", "#FEF3C7"],
    heroDark: ["#4A2118", "#4A1936", "#3D2B12"],
    pageBgLight: ["#FFE9DC", "#FCE7F3", "#FFF7D6"],
    pageBgDark: ["#1D101B", "#261322", "#1B1526"],
  },
  ocean: {
    primary: "#0EA5E9",
    primaryDark: "#0284C7",
    primaryLightLight: "#E0F2FE",
    primaryLightDark: "#12344D",
    primaryBtn: ["#06B6D4", "#3B82F6"],
    aiBanner: ["#0D9488", "#0EA5E9", "#6366F1"],
    aiOrb: ["#34D399", "#06B6D4", "#6366F1"],
    heroLight: ["#CCFBF1", "#DBEAFE", "#E0E7FF"],
    heroDark: ["#113A3B", "#142B52", "#221E54"],
    pageBgLight: ["#DFFAF6", "#E3F2FF", "#EDE9FE"],
    pageBgDark: ["#0B1726", "#0F2036", "#131833"],
  },
  berry: {
    primary: "#EC4899",
    primaryDark: "#BE185D",
    primaryLightLight: "#FCE7F3",
    primaryLightDark: "#4B1836",
    primaryBtn: ["#F43F5E", "#A855F7"],
    aiBanner: ["#EC4899", "#A855F7", "#6366F1"],
    aiOrb: ["#FBBF24", "#EC4899", "#8B5CF6"],
    heroLight: ["#FCE7F3", "#F3E8FF", "#FEF3C7"],
    heroDark: ["#4D163A", "#351A54", "#3D2912"],
    pageBgLight: ["#FDE2F3", "#EFE4FF", "#FFF3DB"],
    pageBgDark: ["#1B0E24", "#241233", "#18132B"],
  },
};

export function buildTheme(resolvedMode: ResolvedThemeMode, paletteId: ColorPaletteId) {
  const isDark = resolvedMode === "dark";
  const accent = PALETTE_ACCENTS[paletteId];

  const colors: ThemeColors = isDark
    ? {
        primary: accent.primary,
        primaryDark: "#C4B5FD",
        primaryLight: accent.primaryLightDark,
        primarySoft: "#231E46",

        coral: "#FB7185",
        coralLight: "#4A1C2B",
        mint: "#34D399",
        mintDark: "#6EE7B7",
        mintLight: "#123C33",
        sky: "#38BDF8",
        skyLight: "#12334D",
        amber: "#FBBF24",
        amberLight: "#453012",
        pink: "#F472B6",
        pinkLight: "#4A1B39",

        background: "#110E24",
        backgroundWarm: "#181433",
        surface: "#1D183B",
        surfaceElevated: "#26204D",
        surfaceSubtle: "#282252",
        border: "#342E63",
        borderStrong: "#494085",

        text: "#F8FAFC",
        textSecondary: "#C7C4E2",
        textMuted: "#928EB8",

        success: "#34D399",
        successBg: "#123C33",
        warning: "#FBBF24",
        warningBg: "#453012",
        danger: "#FDA4AF",
        dangerBg: "#4C1D24",
        info: "#7DD3FC",
        infoBg: "#12334D",

        bentoPurpleBg: "#2A2159",
        bentoMintBg: "#143D38",
        bentoCoralBg: "#471E2E",
        bentoAmberBg: "#422E14",
        bentoSkyBg: "#153252",
        bentoPinkBg: "#441B3B",
      }
    : {
        primary: accent.primary,
        primaryDark: accent.primaryDark,
        primaryLight: accent.primaryLightLight,
        primarySoft: "#F4F0FF",

        coral: "#FF6B78",
        coralLight: "#FFE4E8",
        mint: "#10B981",
        mintDark: "#047857",
        mintLight: "#D1FAE5",
        sky: "#0EA5E9",
        skyLight: "#E0F2FE",
        amber: "#F59E0B",
        amberLight: "#FEF3C7",
        pink: "#EC4899",
        pinkLight: "#FCE7F3",

        background: "#F5F2FF",
        backgroundWarm: "#FAF7FF",
        surface: "#FFFFFF",
        surfaceElevated: "#FFFFFF",
        surfaceSubtle: "#F2EEFF",
        border: "#E6DFFC",
        borderStrong: "#CFC3F8",

        text: "#1B163A",
        textSecondary: "#5A557A",
        textMuted: "#8782A6",

        success: "#059669",
        successBg: "#D1FAE5",
        warning: "#B45309",
        warningBg: "#FEF3C7",
        danger: "#E11D48",
        dangerBg: "#FFE4E6",
        info: "#0284C7",
        infoBg: "#E0F2FE",

        bentoPurpleBg: "#EFE8FF",
        bentoMintBg: "#DCFCE7",
        bentoCoralBg: "#FFE4E8",
        bentoAmberBg: "#FEF3C7",
        bentoSkyBg: "#E0F2FE",
        bentoPinkBg: "#FCE7F3",
      };

  const gradients: ThemeGradients = {
    pageBg: isDark ? accent.pageBgDark : accent.pageBgLight,
    heroCard: isDark ? accent.heroDark : accent.heroLight,
    primaryButton: accent.primaryBtn,
    coralCta: ["#FF8E72", "#FF5E84"],
    mintCta: ["#34D399", "#38BDF8"],
    amberTimer: ["#FBBF24", "#F97316"],
    aiBanner: accent.aiBanner,
    aiOrb: accent.aiOrb,
    warmCelebrate: isDark
      ? ["#1D2A19", "#2B2514", "#28163A"]
      : ["#ECFCCB", "#FEF08A", "#FCE7F3"],
  };

  const priorityColors: Record<
    string,
    { bg: string; text: string; strip: string; cardBg: string }
  > = isDark
    ? {
        urgent: { bg: "#5C1B2A", text: "#FDA4AF", strip: "#FB7185", cardBg: "#2E192B" },
        high: { bg: "#572B12", text: "#FDBA74", strip: "#FB923C", cardBg: "#2F201D" },
        medium: { bg: "#322566", text: "#C4B5FD", strip: "#A78BFA", cardBg: "#241D47" },
        low: { bg: "#134237", text: "#6EE7B7", strip: "#34D399", cardBg: "#172E33" },
      }
    : {
        urgent: { bg: "#FFE4E8", text: "#BE123C", strip: "#FB7185", cardBg: "#FFF0F3" },
        high: { bg: "#FFEDD5", text: "#C2410C", strip: "#FB923C", cardBg: "#FFF5EB" },
        medium: { bg: "#EDE9FE", text: "#6D28D9", strip: "#8B5CF6", cardBg: "#F4F0FF" },
        low: { bg: "#D1FAE5", text: "#047857", strip: "#10B981", cardBg: "#ECFDF5" },
      };

  const statusColors: Record<string, { bg: string; text: string }> = isDark
    ? {
        planned: { bg: "#163A59", text: "#7DD3FC" },
        in_progress: { bg: "#35266B", text: "#C4B5FD" },
        completed: { bg: "#124235", text: "#6EE7B7" },
        partially_completed: { bg: "#4D3410", text: "#FCD34D" },
        missed: { bg: "#591A2B", text: "#FDA4AF" },
        skipped: { bg: "#2B2845", text: "#CBD5E1" },
        cancelled: { bg: "#2B2845", text: "#94A3B8" },
        no_response: { bg: "#541A3F", text: "#F9A8D4" },
      }
    : {
        planned: { bg: "#DBEAFE", text: "#1D4ED8" },
        in_progress: { bg: "#EDE9FE", text: "#6D28D9" },
        completed: { bg: "#D1FAE5", text: "#047857" },
        partially_completed: { bg: "#FEF3C7", text: "#B45309" },
        missed: { bg: "#FFE4E6", text: "#BE123C" },
        skipped: { bg: "#F1F5F9", text: "#475569" },
        cancelled: { bg: "#F1F5F9", text: "#64748B" },
        no_response: { bg: "#FCE7F3", text: "#BE185D" },
      };

  const categoryColors: Record<string, { bg: string; text: string }> = isDark
    ? {
        Study: { bg: "#2E2363", text: "#C4B5FD" },
        Work: { bg: "#133754", text: "#7DD3FC" },
        Personal: { bg: "#4D1B3B", text: "#F9A8D4" },
        Health: { bg: "#123F33", text: "#6EE7B7" },
        University: { bg: "#4A3212", text: "#FCD34D" },
        General: { bg: "#2D2854", text: "#DDD6FE" },
      }
    : {
        Study: { bg: "#EDE9FE", text: "#6D28D9" },
        Work: { bg: "#E0F2FE", text: "#0369A1" },
        Personal: { bg: "#FCE7F3", text: "#BE185D" },
        Health: { bg: "#D1FAE5", text: "#047857" },
        University: { bg: "#FEF3C7", text: "#B45309" },
        General: { bg: "#F3E8FF", text: "#7E22CE" },
      };

  const shadows = {
    card: {
      shadowColor: isDark ? "#000000" : accent.primary,
      shadowOpacity: isDark ? 0.35 : 0.12,
      shadowOffset: { width: 0, height: 6 },
      shadowRadius: 16,
      elevation: 4,
    },
    floatingDock: {
      shadowColor: isDark ? "#000000" : accent.primaryDark,
      shadowOpacity: isDark ? 0.5 : 0.2,
      shadowOffset: { width: 0, height: 10 },
      shadowRadius: 24,
      elevation: 12,
    },
    orb: {
      shadowColor: accent.primary,
      shadowOpacity: 0.45,
      shadowOffset: { width: 0, height: 6 },
      shadowRadius: 16,
      elevation: 10,
    },
  };

  return {
    isDark,
    colors,
    gradients,
    priorityColors,
    statusColors,
    categoryColors,
    shadows,
  };
}
