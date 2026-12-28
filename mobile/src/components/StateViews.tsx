import React from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";

import { useTheme } from "../context/ThemeContext";
import { Button } from "./Button";
import { PilotMascot } from "./PilotMascot";

export function LoadingView({ message = "Loading..." }: { message?: string }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.center, { backgroundColor: colors.background }]}>
      <PilotMascot mood="calm" size={88} />
      <ActivityIndicator size="small" color={colors.primary} style={{ marginTop: 10 }} />
      <Text style={[styles.mutedText, { color: colors.textSecondary }]}>{message}</Text>
    </View>
  );
}

export function EmptyView({
  title,
  subtitle,
  actionTitle,
  onAction,
}: {
  title: string;
  subtitle: string;
  actionTitle?: string;
  onAction?: () => void;
}) {
  const { colors, shadows } = useTheme();
  return (
    <View
      style={[
        styles.emptyBox,
        { backgroundColor: colors.surface, borderColor: colors.border },
        shadows.card,
      ]}
    >
      <PilotMascot mood="happy" size={84} />
      <Text style={[styles.emptyTitle, { color: colors.text }]}>{title}</Text>
      <Text style={[styles.emptySubtitle, { color: colors.textSecondary }]}>{subtitle}</Text>
      {actionTitle && onAction ? (
        <Button title={actionTitle} onPress={onAction} style={{ marginTop: 14, minWidth: 180 }} />
      ) : null}
    </View>
  );
}

export function ErrorBanner({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  const { colors } = useTheme();
  return (
    <View style={[styles.errorBox, { backgroundColor: colors.dangerBg, borderColor: colors.coral }]}>
      <Text style={[styles.errorText, { color: colors.danger }]}>{message}</Text>
      {onRetry ? (
        <Button title="Try Again" variant="ghost" onPress={onRetry} style={{ marginTop: 10 }} />
      ) : null}
    </View>
  );
}

export function OfflineBanner({
  queuedCount,
  onSync,
}: {
  queuedCount: number;
  onSync?: () => void;
}) {
  const { colors } = useTheme();
  return (
    <View style={[styles.offlineBox, { backgroundColor: colors.amberLight, borderColor: colors.amber }]}>
      <Text style={[styles.offlineText, { color: colors.warning }]}>
        Offline mode — showing cached data.
        {queuedCount > 0 ? ` ${queuedCount} change(s) queued to sync.` : ""}
      </Text>
      {onSync ? (
        <Button title="Sync Now" variant="secondary" onPress={onSync} style={{ marginTop: 10 }} />
      ) : null}
    </View>
  );
}

export function PermissionDeniedBanner({
  message,
  onAction,
}: {
  message: string;
  onAction?: () => void;
}) {
  const { colors } = useTheme();
  return (
    <View style={[styles.permissionBox, { backgroundColor: colors.skyLight }]}>
      <Text style={[styles.permissionText, { color: colors.info }]}>{message}</Text>
      {onAction ? (
        <Button
          title="Enable Permissions"
          variant="secondary"
          onPress={onAction}
          style={{ marginTop: 10 }}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: 28 },
  mutedText: { marginTop: 10, fontSize: 14, fontWeight: "600" },
  emptyBox: {
    padding: 24,
    borderRadius: 26,
    borderWidth: 1,
    alignItems: "center",
    marginVertical: 8,
  },
  emptyTitle: { fontSize: 17, fontWeight: "800", marginTop: 6 },
  emptySubtitle: { fontSize: 13, textAlign: "center", marginTop: 4, lineHeight: 19 },
  errorBox: { borderRadius: 20, padding: 14, marginBottom: 14, borderWidth: 1 },
  errorText: { fontSize: 13, fontWeight: "700" },
  offlineBox: { borderRadius: 20, padding: 14, marginBottom: 14, borderWidth: 1 },
  offlineText: { fontSize: 13, fontWeight: "700" },
  permissionBox: { borderRadius: 20, padding: 14, marginBottom: 14 },
  permissionText: { fontSize: 13, fontWeight: "600" },
});
