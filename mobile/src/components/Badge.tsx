import React from "react";
import { StyleSheet, Text, View } from "react-native";

import { useTheme } from "../context/ThemeContext";

export function Badge({
  label,
  bg,
  color,
}: {
  label: string;
  bg?: string;
  color?: string;
}) {
  const { colors } = useTheme();
  return (
    <View style={[styles.badge, { backgroundColor: bg ?? colors.surfaceSubtle }]}>
      <Text style={[styles.text, { color: color ?? colors.textSecondary }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    alignSelf: "flex-start",
  },
  text: {
    fontSize: 11,
    fontWeight: "800",
    textTransform: "uppercase",
    letterSpacing: 0.4,
  },
});
