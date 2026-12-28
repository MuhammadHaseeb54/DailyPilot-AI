import React from "react";
import { LinearGradient } from "expo-linear-gradient";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";

import { useTheme } from "../context/ThemeContext";

const DAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function WeekDayStrip({
  selectedOffset,
  onSelectOffset,
}: {
  selectedOffset: number;
  onSelectOffset: (offset: number) => void;
}) {
  const { colors, gradients, shadows } = useTheme();
  const offsets = [-2, -1, 0, 1, 2, 3, 4];

  return (
    <View
      style={[
        styles.row,
        { backgroundColor: colors.surface, borderColor: colors.border },
        shadows.card,
      ]}
    >
      {offsets.map((offset) => {
        const d = new Date();
        d.setDate(d.getDate() + offset);
        const active = offset === selectedOffset;
        const isToday = offset === 0;

        if (active) {
          return (
            <TouchableOpacity
              key={offset}
              onPress={() => onSelectOffset(offset)}
              style={{ flex: 1, borderRadius: 16, overflow: "hidden" }}
              activeOpacity={0.85}
            >
              <LinearGradient
                colors={gradients.primaryButton}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.dayPill}
              >
                <Text style={[styles.dayName, { color: "rgba(255,255,255,0.88)" }]}>
                  {DAY_LABELS[d.getDay()]}
                </Text>
                <View style={styles.numCircleActive}>
                  <Text style={[styles.dayNum, { color: "#FFFFFF" }]}>{d.getDate()}</Text>
                </View>
                <View style={[styles.dot, { backgroundColor: "#FFFFFF" }]} />
              </LinearGradient>
            </TouchableOpacity>
          );
        }

        return (
          <TouchableOpacity
            key={offset}
            onPress={() => onSelectOffset(offset)}
            style={[styles.dayPill, { flex: 1 }]}
            activeOpacity={0.8}
          >
            <Text style={[styles.dayName, { color: colors.textMuted }]}>
              {DAY_LABELS[d.getDay()]}
            </Text>
            <View style={styles.numCircle}>
              <Text style={[styles.dayNum, { color: colors.text }]}>{d.getDate()}</Text>
            </View>
            <View
              style={[
                styles.dot,
                { backgroundColor: isToday ? colors.coral : "transparent" },
              ]}
            />
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    borderRadius: 22,
    padding: 8,
    borderWidth: 1,
    marginBottom: 14,
    gap: 2,
  },
  dayPill: {
    alignItems: "center",
    paddingVertical: 8,
    borderRadius: 16,
    gap: 4,
  },
  dayName: { fontSize: 11, fontWeight: "700" },
  numCircle: { width: 28, height: 28, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  numCircleActive: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.22)",
  },
  dayNum: { fontSize: 14, fontWeight: "800" },
  dot: { width: 5, height: 5, borderRadius: 2.5 },
});
