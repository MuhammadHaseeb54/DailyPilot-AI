import React, { useState } from "react";
import { ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { router } from "expo-router";

import { Button } from "../src/components/Button";
import { ErrorBanner } from "../src/components/StateViews";
import { useAuth } from "../src/context/AuthContext";
import { Colors } from "../src/theme/colors";

export default function RegisterScreen() {
  const { register } = useAuth();
  const detectedTz =
    Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";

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
    <ScrollView style={styles.container} contentContainerStyle={{ padding: 20 }}>
      <View style={styles.card}>
        <Text style={styles.title}>Create your account</Text>
        <Text style={styles.subtitle}>
          Start organizing your daily routines with smart scheduling and check-ins.
        </Text>

        {error ? <ErrorBanner message={error} /> : null}

        <Text style={styles.label}>Display Name</Text>
        <TextInput
          value={displayName}
          onChangeText={setDisplayName}
          placeholder="Your name"
          style={styles.input}
        />

        <Text style={styles.label}>Email</Text>
        <TextInput
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          keyboardType="email-address"
          placeholder="you@example.com"
          style={styles.input}
        />

        <Text style={styles.label}>Password (min 8 chars)</Text>
        <TextInput
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          placeholder="Strong password"
          style={styles.input}
        />

        <Text style={styles.label}>IANA Timezone</Text>
        <TextInput
          value={timezone}
          onChangeText={setTimezone}
          autoCapitalize="none"
          placeholder="UTC or Asia/Karachi"
          style={styles.input}
        />

        <Button
          title="Create Account"
          onPress={handleRegister}
          loading={submitting}
          style={{ marginTop: 18 }}
        />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  card: {
    backgroundColor: Colors.surface,
    borderRadius: 20,
    padding: 20,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  title: { fontSize: 22, fontWeight: "800", color: Colors.text },
  subtitle: { fontSize: 13, color: Colors.textSecondary, marginTop: 4, marginBottom: 14 },
  label: { fontSize: 13, fontWeight: "700", color: Colors.textSecondary, marginTop: 10, marginBottom: 6 },
  input: {
    backgroundColor: Colors.surfaceSubtle,
    borderRadius: 12,
    padding: 12,
    fontSize: 15,
    color: Colors.text,
    borderWidth: 1,
    borderColor: Colors.border,
  },
});
