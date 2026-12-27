import React from "react";
import { StyleSheet, Text, View } from "react-native";

import { Colors } from "../theme/colors";

export function Badge({
  label,
  bg = Colors.surfaceSubtle,
  color = Colors.textSecondary,
}: {
  label: string;
  bg?: string;
  color?: string;
}) {
  return (
    <View style={[styles.badge, { backgroundColor: bg }]}>
      <Text style={[styles.text, { color }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
    alignSelf: "flex-start",
  },
  text: {
    fontSize: 11,
    fontWeight: "700",
    textTransform: "uppercase",
    letterSpacing: 0.4,
  },
});
