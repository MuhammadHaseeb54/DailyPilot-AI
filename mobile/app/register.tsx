import React, { useState } from "react";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { router } from "expo-router";

import { Button } from "../src/components/Button";
import { PilotMascot } from "../src/components/PilotMascot";
import { ErrorBanner } from "../src/components/StateViews";
import { useAuth } from "../src/context/AuthContext";
import { useTheme } from "../src/context/ThemeContext";

export default function RegisterScreen() {
  const { register } = useAuth();
  const { colors, gradients, shadows, mode, cycleMode } = useTheme();
  const detectedTz = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";

  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [timezone, setTimezone] = useState(detectedTz);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleRegister = async () => {
    if (!displayName.trim() || !email.trim() || password.length < 8) {
      setError("Enter your name, a valid email, and a password of at least 8 characters.");
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      await register(email.trim(), password, displayName.trim(), timezone.trim() || "UTC");
      router.replace("/(tabs)/home");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Registration failed.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <LinearGradient colors={gradients.pageBg} style={{ flex: 1 }}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.topRow}>
          <TouchableOpacity
            onPress={() => router.back()}
            style={[styles.backBtn, { backgroundColor: colors.surface }]}
          >
            <Ionicons name="chevron-back" size={20} color={colors.text} />
          </TouchableOpacity>
          <TouchableOpacity
            onPress={cycleMode}
            style={[styles.modeChip, { backgroundColor: colors.surface, borderColor: colors.border }]}
          >
            <Ionicons
              name={mode === "dark" ? "moon" : mode === "light" ? "sunny" : "phone-portrait"}
              size={15}
              color={colors.primary}
            />
            <Text style={[styles.modeText, { color: colors.text }]}>{mode.toUpperCase()}</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.hero}>
          <PilotMascot mood="celebrate" size={98} />
          <Text style={[styles.title, { color: colors.text }]}>
            Take Control of Your Productivity
          </Text>
          <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
            Plan smart and hit your daily goals without missing a beat.
          </Text>
        </View>

        <View
          style={[
            styles.card,
            { backgroundColor: colors.surface, borderColor: colors.border },
            shadows.card,
          ]}
        >
          {error ? <ErrorBanner message={error} /> : null}

          <Text style={[styles.label, { color: colors.textSecondary }]}>Display Name</Text>
          <TextInput
            value={displayName}
            onChangeText={setDisplayName}
            placeholder="Your name"
            placeholderTextColor={colors.textMuted}
            style={[
              styles.input,
              { backgroundColor: colors.surfaceSubtle, color: colors.text, borderColor: colors.border },
            ]}
          />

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
              { backgroundColor: colors.surfaceSubtle, color: colors.text, borderColor: colors.border },
            ]}
          />

          <Text style={[styles.label, { color: colors.textSecondary }]}>Password (min 8 chars)</Text>
          <TextInput
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            placeholder="Strong password"
            placeholderTextColor={colors.textMuted}
            style={[
              styles.input,
              { backgroundColor: colors.surfaceSubtle, color: colors.text, borderColor: colors.border },
            ]}
          />

          <Text style={[styles.label, { color: colors.textSecondary }]}>IANA Timezone</Text>
          <TextInput
            value={timezone}
            onChangeText={setTimezone}
            autoCapitalize="none"
            placeholder="UTC or Asia/Karachi"
            placeholderTextColor={colors.textMuted}
            style={[
              styles.input,
              { backgroundColor: colors.surfaceSubtle, color: colors.text, borderColor: colors.border },
            ]}
          />

          <Button
            title="Get Started"
            variant="mint"
            onPress={handleRegister}
            loading={submitting}
            style={{ marginTop: 20 }}
          />
        </View>
      </ScrollView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  scrollContent: {
    flexGrow: 1,
    padding: 20,
    paddingTop: 42,
    maxWidth: 480,
    width: "100%",
    alignSelf: "center",
  },
  topRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 8,
  },
  backBtn: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  modeChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
  },
  modeText: { fontSize: 11, fontWeight: "800" },
  hero: { alignItems: "center", marginBottom: 16 },
  title: { fontSize: 24, fontWeight: "900", textAlign: "center", marginTop: 6 },
  subtitle: { fontSize: 13, textAlign: "center", marginTop: 6 },
  card: { borderRadius: 28, padding: 22, borderWidth: 1 },
  label: {
    fontSize: 12,
    fontWeight: "800",
    marginTop: 10,
    marginBottom: 6,
    textTransform: "uppercase",
    letterSpacing: 0.4,
  },
  input: { borderRadius: 16, padding: 13, fontSize: 15, borderWidth: 1 },
});
