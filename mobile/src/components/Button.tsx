import React from "react";
import { LinearGradient } from "expo-linear-gradient";
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  TouchableOpacity,
  type ViewStyle,
} from "react-native";

import { useTheme } from "../context/ThemeContext";

interface ButtonProps {
  title: string;
  onPress: () => void;
  variant?: "primary" | "coral" | "mint" | "amber" | "secondary" | "danger" | "ghost";
  loading?: boolean;
  disabled?: boolean;
  style?: ViewStyle;
}

export function Button({
  title,
  onPress,
  variant = "primary",
  loading = false,
  disabled = false,
  style,
}: ButtonProps) {
  const { colors, gradients, shadows } = useTheme();
  const isDisabled = disabled || loading;

  if (variant === "primary" || variant === "coral" || variant === "mint" || variant === "amber") {
    const gradient =
      variant === "coral"
        ? gradients.coralCta
        : variant === "mint"
        ? gradients.mintCta
        : variant === "amber"
        ? gradients.amberTimer
        : gradients.primaryButton;
    const textColor = variant === "mint" ? "#0B2922" : "#FFFFFF";

    return (
      <TouchableOpacity
        accessibilityRole="button"
        activeOpacity={0.85}
        onPress={onPress}
        disabled={isDisabled}
        style={[styles.wrapper, shadows.card, isDisabled && styles.disabled, style]}
      >
        <LinearGradient
          colors={gradient}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.gradientInner}
        >
          {loading ? (
            <ActivityIndicator size="small" color={textColor} />
          ) : (
            <Text style={[styles.label, { color: textColor }]}>{title}</Text>
          )}
        </LinearGradient>
      </TouchableOpacity>
    );
  }

  const bg =
    variant === "danger"
      ? colors.danger
      : variant === "secondary"
      ? colors.primaryLight
      : colors.surface;

  const textColor =
    variant === "danger"
      ? "#FFFFFF"
      : variant === "secondary"
      ? colors.primaryDark
      : colors.text;

  return (
    <TouchableOpacity
      accessibilityRole="button"
      activeOpacity={0.8}
      onPress={onPress}
      disabled={isDisabled}
      style={[
        styles.solidButton,
        { backgroundColor: bg },
        variant === "ghost" && { borderWidth: 1.5, borderColor: colors.borderStrong },
        isDisabled && styles.disabled,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={textColor} />
      ) : (
        <Text style={[styles.label, { color: textColor }]}>{title}</Text>
      )}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  wrapper: { borderRadius: 999, overflow: "hidden" },
  gradientInner: {
    paddingVertical: 13,
    paddingHorizontal: 20,
    alignItems: "center",
    justifyContent: "center",
    minHeight: 46,
    borderRadius: 999,
  },
  solidButton: {
    paddingVertical: 12,
    paddingHorizontal: 18,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center",
    minHeight: 44,
  },
  disabled: { opacity: 0.55 },
  label: { fontSize: 15, fontWeight: "800", letterSpacing: 0.2 },
});
