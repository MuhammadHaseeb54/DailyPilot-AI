import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Platform, useColorScheme } from "react-native";

import {
  buildTheme,
  type ColorPaletteId,
  type ResolvedThemeMode,
  type ThemeMode,
} from "../theme/palettes";

const MODE_KEY = "daypilot_theme_mode_v1";
const PALETTE_KEY = "daypilot_theme_palette_v1";

async function readPref(key: string): Promise<string | null> {
  if (Platform.OS === "web") {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  }
  try {
    return await AsyncStorage.getItem(key);
  } catch {
    return null;
  }
}

async function writePref(key: string, value: string): Promise<void> {
  if (Platform.OS === "web") {
    try {
      localStorage.setItem(key, value);
    } catch {
      // ignore storage errors
    }
    return;
  }
  try {
    await AsyncStorage.setItem(key, value);
  } catch {
    // ignore
  }
}

interface ThemeContextValue extends ReturnType<typeof buildTheme> {
  mode: ThemeMode;
  resolvedMode: ResolvedThemeMode;
  palette: ColorPaletteId;
  setMode: (mode: ThemeMode) => void;
  setPalette: (palette: ColorPaletteId) => void;
  cycleMode: () => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const systemScheme = useColorScheme();
  const [mode, setModeState] = useState<ThemeMode>("light");
  const [palette, setPaletteState] = useState<ColorPaletteId>("aurora");

  useEffect(() => {
    (async () => {
      const [savedMode, savedPalette] = await Promise.all([
        readPref(MODE_KEY),
        readPref(PALETTE_KEY),
      ]);
      if (savedMode === "light" || savedMode === "dark" || savedMode === "system") {
        setModeState(savedMode);
      }
      if (
        savedPalette === "aurora" ||
        savedPalette === "sunset" ||
        savedPalette === "ocean" ||
        savedPalette === "berry"
      ) {
        setPaletteState(savedPalette);
      }
    })();
  }, []);

  const setMode = useCallback((next: ThemeMode) => {
    setModeState(next);
    void writePref(MODE_KEY, next);
  }, []);

  const setPalette = useCallback((next: ColorPaletteId) => {
    setPaletteState(next);
    void writePref(PALETTE_KEY, next);
  }, []);

  const cycleMode = useCallback(() => {
    setModeState((prev) => {
      const next: ThemeMode = prev === "light" ? "dark" : prev === "dark" ? "system" : "light";
      void writePref(MODE_KEY, next);
      return next;
    });
  }, []);

  const resolvedMode: ResolvedThemeMode =
    mode === "system" ? (systemScheme === "dark" ? "dark" : "light") : mode;

  const value = useMemo<ThemeContextValue>(() => {
    const built = buildTheme(resolvedMode, palette);
    return {
      ...built,
      mode,
      resolvedMode,
      palette,
      setMode,
      setPalette,
      cycleMode,
    };
  }, [resolvedMode, palette, mode, setMode, setPalette, cycleMode]);

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    const fallback = buildTheme("light", "aurora");
    return {
      ...fallback,
      mode: "light",
      resolvedMode: "light",
      palette: "aurora",
      setMode: () => {},
      setPalette: () => {},
      cycleMode: () => {},
    };
  }
  return ctx;
}
