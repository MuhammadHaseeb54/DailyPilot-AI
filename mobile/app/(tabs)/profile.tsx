import React, { useEffect, useState } from "react";
import { Alert, ScrollView, StyleSheet, Switch, Text, TextInput, View } from "react-native";
import { router } from "expo-router";

import { Badge } from "../../src/components/Badge";
import { Button } from "../../src/components/Button";
import { Card } from "../../src/components/Card";
import { ErrorBanner, PermissionDeniedBanner } from "../../src/components/StateViews";
import { useAuth } from "../../src/context/AuthContext";
import { daypilotApi } from "../../src/services/daypilotApi";
import { requestNotificationPermissions } from "../../src/services/notifications";
import { Colors } from "../../src/theme/colors";
import type { CalendarConnection } from "../../src/types/api";

export default function ProfileScreen() {
  const { user, logout, refreshProfile } = useAuth();

  const [displayName, setDisplayName] = useState(user?.display_name ?? "");
  const [timezone, setTimezone] = useState(user?.timezone ?? "UTC");
  const [workdayStart, setWorkdayStart] = useState(user?.preferences.workday_start ?? "09:00");
  const [workdayEnd, setWorkdayEnd] = useState(user?.preferences.workday_end ?? "18:00");
  const [quietEnabled, setQuietEnabled] = useState(user?.preferences.quiet_hours_enabled ?? true);
  const [quietStart, setQuietStart] = useState(user?.preferences.quiet_hours_start ?? "22:00");
  const [quietEnd, setQuietEnd] = useState(user?.preferences.quiet_hours_end ?? "07:00");
  const [genericLockscreen, setGenericLockscreen] = useState(
    user?.preferences.generic_lockscreen_notifications ?? true
  );
  const [calendars, setCalendars] = useState<CalendarConnection[]>([]);
  const [permissionNotice, setPermissionNotice] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    daypilotApi
      .listCalendarConnections()
      .then(setCalendars)
      .catch(() => {});
  }, []);

  const handleSavePreferences = async () => {
    setSaving(true);
    setError(null);
    setStatusMsg(null);
    try {
      await daypilotApi.updateMe({
        display_name: displayName.trim(),
        timezone: timezone.trim(),
        workday_start: workdayStart.trim(),
        workday_end: workdayEnd.trim(),
        quiet_hours_enabled: quietEnabled,
        quiet_hours_start: quietStart.trim(),
        quiet_hours_end: quietEnd.trim(),
        generic_lockscreen_notifications: genericLockscreen,
      });
      await refreshProfile();
      setStatusMsg("Preferences saved. Any timezone changes recalculated future reminders.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to save settings.");
    } finally {
      setSaving(false);
    }
  };

  const handleEnableNotifications = async () => {
    const res = await requestNotificationPermissions();
    if (!res.granted) {
      setPermissionNotice(res.guidance ?? "Notification permission denied.");
      return;
    }
    setPermissionNotice(null);
    if (res.expoPushToken) {
      await daypilotApi.updateMe({ expo_push_token: res.expoPushToken });
    }
    setStatusMsg("Notification permissions granted.");
  };

  const handleConnectMockCalendar = async () => {
    try {
      await daypilotApi.connectCalendar({
        provider: "google",
        external_account_email: user?.email ?? "pilot@example.com",
        access_token: "mock-local-calendar-token",
      });
      const syncRes = await daypilotApi.syncCalendar("google");
      const list = await daypilotApi.listCalendarConnections();
      setCalendars(list);
      setStatusMsg(syncRes.message);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Calendar sync failed.");
    }
  };

  const handleDisconnectCalendar = async (provider: string) => {
    await daypilotApi.disconnectCalendar(provider);
    setCalendars((prev) => prev.filter((c) => c.provider !== provider));
    setStatusMsg(`Disconnected ${provider} calendar.`);
  };

  const handleExport = async () => {
    try {
      const exported = await daypilotApi.exportMyData();
      Alert.alert(
        "Data Export Ready",
        `Exported ${Object.keys(exported).length} sections (user, tasks, occurrences, check-ins, proposals).`
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Export failed.");
    }
  };

  const handleDeleteAccount = () => {
    Alert.alert(
      "Delete Account",
      "Permanently delete your account and all tasks, schedules, and history?",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: async () => {
            await daypilotApi.deleteMyAccount();
            await logout();
            router.replace("/login");
          },
        },
      ]
    );
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
      {error ? <ErrorBanner message={error} /> : null}
      {statusMsg ? (
        <Card style={styles.successBanner}>
          <Text style={styles.successText}>{statusMsg}</Text>
        </Card>
      ) : null}
      {permissionNotice ? (
        <PermissionDeniedBanner
          message={permissionNotice}
          onAction={handleEnableNotifications}
        />
      ) : null}

      <Card>
        <Text style={styles.sectionTitle}>Profile & Working Hours</Text>
        <Text style={styles.label}>Display Name</Text>
        <TextInput value={displayName} onChangeText={setDisplayName} style={styles.input} />

        <Text style={styles.label}>IANA Timezone (recalculates reminders on change)</Text>
        <TextInput value={timezone} onChangeText={setTimezone} style={styles.input} />

        <View style={styles.twoCol}>
          <View style={{ flex: 1 }}>
            <Text style={styles.label}>Workday Start</Text>
            <TextInput value={workdayStart} onChangeText={setWorkdayStart} style={styles.input} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.label}>Workday End</Text>
            <TextInput value={workdayEnd} onChangeText={setWorkdayEnd} style={styles.input} />
          </View>
        </View>
      </Card>

      <Card>
        <Text style={styles.sectionTitle}>Reminders & Privacy</Text>
        <View style={styles.switchRow}>
          <Text style={styles.switchLabel}>Respect Quiet Hours</Text>
          <Switch value={quietEnabled} onValueChange={setQuietEnabled} />
        </View>
        <View style={styles.twoCol}>
          <View style={{ flex: 1 }}>
            <Text style={styles.label}>Quiet Start</Text>
            <TextInput value={quietStart} onChangeText={setQuietStart} style={styles.input} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.label}>Quiet End</Text>
            <TextInput value={quietEnd} onChangeText={setQuietEnd} style={styles.input} />
          </View>
        </View>
        <View style={styles.switchRow}>
          <Text style={styles.switchLabel}>Generic Lock-Screen Notifications (hide titles)</Text>
          <Switch value={genericLockscreen} onValueChange={setGenericLockscreen} />
        </View>

        <Button
          title="Save Preferences"
          onPress={handleSavePreferences}
          loading={saving}
          style={{ marginTop: 14 }}
        />
        <Button
          title="Configure Device Notification Permissions"
          variant="secondary"
          onPress={handleEnableNotifications}
          style={{ marginTop: 8 }}
        />
      </Card>

      <Card>
        <Text style={styles.sectionTitle}>External Calendar Sync</Text>
        {calendars.length === 0 ? (
          <Button
            title="Connect & Sync Calendar (Adapter)"
            variant="secondary"
            onPress={handleConnectMockCalendar}
          />
        ) : (
          calendars.map((c) => (
            <View key={c.id} style={styles.calRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.calTitle}>
                  {c.provider.toUpperCase()} ({c.adapter_mode})
                </Text>
                <Text style={styles.calSub}>{c.external_account_email}</Text>
              </View>
              <Badge label={c.status} />
              <Button
                title="Disconnect"
                variant="ghost"
                onPress={() => handleDisconnectCalendar(c.provider)}
              />
            </View>
          ))
        )}
      </Card>

      <Card>
        <Text style={styles.sectionTitle}>Insights & Data Rights</Text>
        <Button
          title="Open Productivity Analytics"
          variant="secondary"
          onPress={() => router.push("/analytics")}
        />
        <Button
          title="Export My Data (JSON)"
          variant="ghost"
          onPress={handleExport}
          style={{ marginTop: 8 }}
        />
        <Button
          title="Sign Out"
          variant="ghost"
          onPress={async () => {
            await logout();
            router.replace("/login");
          }}
          style={{ marginTop: 8 }}
        />
        <Button
          title="Delete Account"
          variant="danger"
          onPress={handleDeleteAccount}
          style={{ marginTop: 8 }}
        />
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  sectionTitle: { fontSize: 16, fontWeight: "800", color: Colors.text, marginBottom: 8 },
  label: { fontSize: 12, fontWeight: "700", color: Colors.textSecondary, marginTop: 8, marginBottom: 4 },
  input: {
    backgroundColor: Colors.surfaceSubtle,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 10,
    fontSize: 14,
    color: Colors.text,
  },
  twoCol: { flexDirection: "row", gap: 10 },
  switchRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 10 },
  switchLabel: { flex: 1, fontSize: 14, color: Colors.text, marginRight: 8 },
  calRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  calTitle: { fontSize: 14, fontWeight: "700", color: Colors.text },
  calSub: { fontSize: 12, color: Colors.textSecondary },
  successBanner: { backgroundColor: Colors.successBg, borderColor: "#86EFAC" },
  successText: { color: Colors.success, fontWeight: "600", fontSize: 13 },
});
