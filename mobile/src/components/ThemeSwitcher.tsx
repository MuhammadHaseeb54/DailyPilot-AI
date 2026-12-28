import React from "react";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";

import { useTheme } from "../context/ThemeContext";
import { PALETTE_OPTIONS, type ThemeMode } from "../theme/palettes";

const MODES: Array<{ id: ThemeMode; label: string; icon: "sunny" | "moon" | "phone-portrait" }> = [
  { id: "light", label: "Light", icon: "sunny" },
  { id: "dark", label: "Dark", icon: "moon" },
  { id: "system", label: "Auto", icon: "phone-portrait" },
];

/**
 * Interactive Appearance & Color Palette Selector (Light / Dark / Auto + 4 vibrant palettes).
 */
export function ThemeSwitcher() {
  const { mode, palette, setMode, setPalette, colors } = useTheme();

  return (
    <View>
      <Text style={[styles.subLabel, { color: colors.textSecondary }]}>Display Mode</Text>
      <View style={[styles.modeRow, { backgroundColor: colors.surfaceSubtle }]}>
        {MODES.map((m) => {
          const active = mode === m.id;
          return (
            <TouchableOpacity
              key={m.id}
              onPress={() => setMode(m.id)}
              style={[
                styles.modePill,
                active && { backgroundColor: colors.primary },
              ]}
            >
              <Ionicons
                name={m.icon}
                size={15}
                color={active ? "#FFFFFF" : colors.textSecondary}
              />
              <Text
                style={[
                  styles.modeText,
                  { color: active ? "#FFFFFF" : colors.textSecondary },
                ]}
              >
                {m.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      <Text style={[styles.subLabel, { color: colors.textSecondary, marginTop: 14 }]}>
        Color Theme
      </Text>
      <View style={styles.paletteGrid}>
        {PALETTE_OPTIONS.map((p) => {
          const active = palette === p.id;
          return (
            <TouchableOpacity
              key={p.id}
              onPress={() => setPalette(p.id)}
              style={[
                styles.paletteCard,
                {
                  backgroundColor: colors.surfaceSubtle,
                  borderColor: active ? colors.primary : colors.border,
                  borderWidth: active ? 2 : 1,
                },
              ]}
            >
              <LinearGradient
                colors={[p.swatches[0], p.swatches[1], p.swatches[2]]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.swatchBar}
              />
              <Text style={[styles.paletteName, { color: colors.text }]}>{p.name}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  subLabel: {
    fontSize: 11,
    fontWeight: "800",
    textTransform: "uppercase",
    letterSpacing: 0.5,
    marginBottom: 8,
  },
  modeRow: {
    flexDirection: "row",
    borderRadius: 16,
    padding: 4,
    gap: 4,
  },
  modePill: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 10,
    borderRadius: 13,
  },
  modeText: { fontSize: 13, fontWeight: "800" },
  paletteGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  paletteCard: {
    width: "48%",
    borderRadius: 16,
    padding: 10,
    alignItems: "center",
    gap: 6,
  },
  swatchBar: {
    width: "100%",
    height: 16,
    borderRadius: 8,
  },
  paletteName: { fontSize: 13, fontWeight: "800" },
});
