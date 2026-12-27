import React from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";

import { Colors } from "../theme/colors";
import { Button } from "./Button";

export function LoadingView({ message = "Loading..." }: { message?: string }) {
  return (
    <View style={styles.center}>
      <ActivityIndicator size="large" color={Colors.primary} />
      <Text style={styles.mutedText}>{message}</Text>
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
  return (
    <View style={styles.emptyBox}>
      <Text style={styles.emptyTitle}>{title}</Text>
      <Text style={styles.emptySubtitle}>{subtitle}</Text>
      {actionTitle && onAction ? (
        <Button title={actionTitle} onPress={onAction} style={{ marginTop: 12 }} />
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
  return (
    <View style={styles.errorBox}>
      <Text style={styles.errorText}>{message}</Text>
      {onRetry ? (
        <Button
          title="Retry"
          variant="ghost"
          onPress={onRetry}
          style={{ marginTop: 8, backgroundColor: "#FFFFFF" }}
        />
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
  return (
    <View style={styles.offlineBox}>
      <Text style={styles.offlineText}>
        Offline mode — showing cached data.
        {queuedCount > 0 ? ` ${queuedCount} change(s) queued to sync.` : ""}
      </Text>
      {onSync ? (
        <Button
          title="Retry Sync"
          variant="secondary"
          onPress={onSync}
          style={{ marginTop: 8 }}
        />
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
  return (
    <View style={styles.permissionBox}>
      <Text style={styles.permissionText}>{message}</Text>
      {onAction ? (
        <Button
          title="Request Permission"
          variant="secondary"
          onPress={onAction}
          style={{ marginTop: 8 }}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  mutedText: {
    marginTop: 10,
    color: Colors.textSecondary,
    fontSize: 14,
  },
  emptyBox: {
    padding: 24,
    borderRadius: 16,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: Colors.border,
    backgroundColor: Colors.surface,
    alignItems: "center",
    marginVertical: 8,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: Colors.text,
  },
  emptySubtitle: {
    fontSize: 13,
    color: Colors.textSecondary,
    textAlign: "center",
    marginTop: 4,
  },
  errorBox: {
    backgroundColor: Colors.dangerBg,
    borderRadius: 12,
    padding: 12,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: "#FECACA",
  },
  errorText: {
    color: Colors.danger,
    fontSize: 13,
    fontWeight: "600",
  },
  offlineBox: {
    backgroundColor: Colors.warningBg,
    borderRadius: 12,
    padding: 12,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: "#FDE68A",
  },
  offlineText: {
    color: Colors.warning,
    fontSize: 13,
    fontWeight: "600",
  },
  permissionBox: {
    backgroundColor: Colors.infoBg,
    borderRadius: 12,
    padding: 12,
    marginBottom: 12,
  },
  permissionText: {
    color: Colors.info,
    fontSize: 13,
    fontWeight: "500",
  },
});
