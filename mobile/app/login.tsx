import React, { useState } from "react";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { router } from "expo-router";

import { Button } from "../src/components/Button";
import { PilotMascot } from "../src/components/PilotMascot";
import { ErrorBanner } from "../src/components/StateViews";
import { useAuth } from "../src/context/AuthContext";
import { useTheme } from "../src/context/ThemeContext";
import { PALETTE_OPTIONS } from "../src/theme/palettes";

export default function LoginScreen() {
  const { login } = useAuth();
  const { colors, gradients, shadows, mode, palette, cycleMode, setPalette } = useTheme();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleLogin = async () => {
    if (!email.trim() || !password) {
      setError("Please enter both your email and password.");
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      await login(email.trim(), password);
      router.replace("/(tabs)/home");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to sign in.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <LinearGradient colors={gradients.pageBg} style={{ flex: 1 }}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
        >
          {/* Quick Mode & Palette Bar */}
          <View style={styles.themeBar}>
            <View style={styles.swatchRow}>
              {PALETTE_OPTIONS.map((p) => (
                <TouchableOpacity
                  key={p.id}
                  onPress={() => setPalette(p.id)}
                  style={[
                    styles.swatchDotWrap,
                    palette === p.id && { borderColor: colors.primary, borderWidth: 2 },
                  ]}
                >
                  <LinearGradient
                    colors={[p.swatches[0], p.swatches[1]]}
                    style={styles.swatchDot}
                  />
                </TouchableOpacity>
              ))}
            </View>
            <TouchableOpacity
              onPress={cycleMode}
              style={[
                styles.modeChip,
                { backgroundColor: colors.surface, borderColor: colors.border },
                shadows.card,
              ]}
            >
              <Ionicons
                name={mode === "dark" ? "moon" : mode === "light" ? "sunny" : "phone-portrait"}
                size={15}
                color={colors.primary}
              />
              <Text style={[styles.modeChipText, { color: colors.text }]}>
                {mode.toUpperCase()}
              </Text>
            </TouchableOpacity>
          </View>

          <View style={styles.heroHeader}>
            <LinearGradient colors={gradients.aiBanner} style={styles.brandPill}>
              <Text style={styles.brandText}>✨ DAYPILOT AI</Text>
            </LinearGradient>
            <Text style={[styles.heroTitle, { color: colors.text }]}>
              Build <Text style={{ color: colors.primary }}>Happy Habits</Text>
              {"\n"}Every Day
            </Text>
            <Text style={[styles.heroSubtitle, { color: colors.textSecondary }]}>
              Plan smart, stay accountable, and adapt effortlessly with your colorful AI companion.
            </Text>
            <View style={{ marginTop: 8 }}>
              <PilotMascot mood="happy" size={118} />
            </View>
          </View>

          <View
            style={[
              styles.card,
              { backgroundColor: colors.surface, borderColor: colors.border },
              shadows.card,
            ]}
          >
            <Text style={[styles.cardTitle, { color: colors.text }]}>Welcome back</Text>

            {error ? <ErrorBanner message={error} /> : null}

            <Text style={[styles.label, { color: colors.textSecondary }]}>Email</Text>
            <TextInput
              value={email}
              onChangeText={setEmail}
              autoCapitalize="none"
              keyboardType="email-address"
              placeholder="you@example.com"
              placeholderTextColor={colors.textMuted}
              style={[
                styles.input,
                {
                  backgroundColor: colors.surfaceSubtle,
                  color: colors.text,
                  borderColor: colors.border,
                },
              ]}
            />

            <Text style={[styles.label, { color: colors.textSecondary }]}>Password</Text>
            <TextInput
              value={password}
              onChangeText={setPassword}
              secureTextEntry
              placeholder="••••••••"
              placeholderTextColor={colors.textMuted}
              style={[
                styles.input,
                {
                  backgroundColor: colors.surfaceSubtle,
                  color: colors.text,
                  borderColor: colors.border,
                },
              ]}
            />

            <Button
              title="Enter My Space"
              variant="primary"
              onPress={handleLogin}
              loading={submitting}
              style={{ marginTop: 20 }}
            />

            <TouchableOpacity onPress={() => router.push("/register")} style={styles.linkRow}>
              <Text style={[styles.linkText, { color: colors.textSecondary }]}>
                New to DayPilot AI?{" "}
                <Text style={[styles.linkBold, { color: colors.primary }]}>Create an account</Text>
              </Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  scrollContent: {
    flexGrow: 1,
    justifyContent: "center",
    padding: 20,
    paddingVertical: 30,
    maxWidth: 480,
    width: "100%",
    alignSelf: "center",
  },
  themeBar: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 14,
  },
  swatchRow: { flexDirection: "row", gap: 8 },
  swatchDotWrap: { padding: 3, borderRadius: 16 },
  swatchDot: { width: 22, height: 22, borderRadius: 11 },
  modeChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
  },
  modeChipText: { fontSize: 11, fontWeight: "800" },
  heroHeader: { alignItems: "center", marginBottom: 14 },
  brandPill: {
    paddingHorizontal: 16,
    paddingVertical: 6,
    borderRadius: 999,
    marginBottom: 12,
  },
  brandText: { fontSize: 12, fontWeight: "900", letterSpacing: 1.2, color: "#FFFFFF" },
  heroTitle: { fontSize: 28, fontWeight: "900", textAlign: "center", lineHeight: 34 },
  heroSubtitle: {
    fontSize: 13,
    textAlign: "center",
    marginTop: 6,
    paddingHorizontal: 12,
    lineHeight: 19,
  },
  card: { borderRadius: 28, padding: 22, borderWidth: 1 },
  cardTitle: { fontSize: 20, fontWeight: "800", marginBottom: 8 },
  label: {
    fontSize: 12,
    fontWeight: "800",
    marginTop: 10,
    marginBottom: 6,
    textTransform: "uppercase",
    letterSpacing: 0.4,
  },
  input: { borderRadius: 16, padding: 13, fontSize: 15, borderWidth: 1 },
  linkRow: { marginTop: 18, alignItems: "center" },
  linkText: { fontSize: 14 },
  linkBold: { fontWeight: "800" },
});
