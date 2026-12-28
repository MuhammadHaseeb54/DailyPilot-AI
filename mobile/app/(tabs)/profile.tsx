import React, { useEffect, useState } from "react";
import { LinearGradient } from "expo-linear-gradient";
import { Alert, ScrollView, StyleSheet, Switch, Text, TextInput, TouchableOpacity, View } from "react-native";
import { router } from "expo-router";

import { Badge } from "../../src/components/Badge";
import { Button } from "../../src/components/Button";
import { Card } from "../../src/components/Card";
import { MiniProgressRing } from "../../src/components/Charts";
import { PilotMascot } from "../../src/components/PilotMascot";
import { ErrorBanner, PermissionDeniedBanner } from "../../src/components/StateViews";
import { ThemeSwitcher } from "../../src/components/ThemeSwitcher";
import { useAuth } from "../../src/context/AuthContext";
import { useTheme } from "../../src/context/ThemeContext";
import { daypilotApi } from "../../src/services/daypilotApi";
import { requestNotificationPermissions } from "../../src/services/notifications";
import type { CalendarConnection, WeeklyInsight } from "../../src/types/api";

export default function ProfileScreen() {
  const { user, logout, refreshProfile } = useAuth();
  const { colors, gradients, shadows } = useTheme();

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
  const [emailRemindersEnabled, setEmailRemindersEnabled] = useState(
    user?.preferences.email_reminders_enabled ?? true
  );
  const [defaultChannel, setDefaultChannel] = useState<"push" | "local" | "email" | "both">(
    user?.preferences.default_reminder_channel ?? "both"
  );
  const [testingEmail, setTestingEmail] = useState(false);
  const [calendars, setCalendars] = useState<CalendarConnection[]>([]);
  const [weekly, setWeekly] = useState<WeeklyInsight | null>(null);
  const [permissionNotice, setPermissionNotice] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    daypilotApi.listCalendarConnections().then(setCalendars).catch(() => {});
    daypilotApi.getWeeklyInsights().then(setWeekly).catch(() => {});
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
        email_reminders_enabled: emailRemindersEnabled,
        default_reminder_channel: defaultChannel,
      });
      await refreshProfile();
      setStatusMsg("Preferences saved. Any timezone changes recalculated future reminders.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to save settings.");
    } finally {
      setSaving(false);
    }
  };

  const handleSendTestEmail = async () => {
    setTestingEmail(true);
    setError(null);
    setStatusMsg(null);
    try {
      const res = await daypilotApi.sendTestReminderEmail();
      if (res.success) {
        setStatusMsg(res.message);
      } else {
        setError(res.message);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to trigger test reminder email.");
    } finally {
      setTestingEmail(false);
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

  const completed = weekly?.total_completed ?? 0;
  const streak = weekly?.consistency_streak_days ?? 0;
  const points = completed * 50 + streak * 25;
  const level = Math.max(1, Math.floor(points / 200) + 1);

  return (
    <LinearGradient colors={gradients.pageBg} style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={styles.scrollContent}>
        <View style={styles.profileHero}>
          <LinearGradient colors={gradients.aiOrb} style={[styles.avatarRing, shadows.orb]}>
            <View style={[styles.avatarInner, { backgroundColor: colors.surface }]}>
              <PilotMascot mood="happy" size={82} />
            </View>
          </LinearGradient>
          <Text style={[styles.profileName, { color: colors.text }]}>
            {user?.display_name ?? "DayPilot User"}
          </Text>
          <Text style={[styles.profileMeta, { color: colors.primary }]}>
            Lv.{level} Champion • ⭐ {points} pts
          </Text>
          <Text style={[styles.profileEmail, { color: colors.textMuted }]}>{user?.email}</Text>
        </View>

        {/* Full Light / Dark / Auto Mode + 4 Colorful Palettes Card */}
        <Card>
          <Text style={[styles.sectionTitle, { color: colors.text }]}>
            🎨 Appearance & Color Modes
          </Text>
          <ThemeSwitcher />
        </Card>

        <Card>
          <Text style={[styles.sectionTitle, { color: colors.text }]}>My Progress</Text>
          <View style={styles.ringsRow}>
            <MiniProgressRing
              percent={weekly?.completion_rate ?? 0}
              color={colors.mint}
              valueLabel={`${Math.round(weekly?.completion_rate ?? 0)}%`}
              caption="7-Day Rate"
            />
            <MiniProgressRing
              percent={Math.min(100, streak * 15)}
              color={colors.coral}
              valueLabel={`${streak}d`}
              caption="Streak"
            />
            <MiniProgressRing
              percent={Math.min(100, completed * 10)}
              color={colors.primary}
              valueLabel={`${completed}`}
              caption="Completed"
            />
          </View>
        </Card>

        {error ? <ErrorBanner message={error} /> : null}
        {statusMsg ? (
          <Card style={{ backgroundColor: colors.mintLight, borderColor: colors.mint }}>
            <Text style={[styles.successText, { color: colors.mintDark }]}>{statusMsg}</Text>
          </Card>
        ) : null}
        {permissionNotice ? (
          <PermissionDeniedBanner
            message={permissionNotice}
            onAction={handleEnableNotifications}
          />
        ) : null}

        <Card>
          <Text style={[styles.sectionTitle, { color: colors.text }]}>
            Working Hours & Timezone
          </Text>
          <Text style={[styles.label, { color: colors.textSecondary }]}>Display Name</Text>
          <TextInput
            value={displayName}
            onChangeText={setDisplayName}
            style={[
              styles.input,
              { backgroundColor: colors.surfaceSubtle, borderColor: colors.border, color: colors.text },
            ]}
          />

          <Text style={[styles.label, { color: colors.textSecondary }]}>
            IANA Timezone (recalculates reminders)
          </Text>
          <TextInput
            value={timezone}
            onChangeText={setTimezone}
            style={[
              styles.input,
              { backgroundColor: colors.surfaceSubtle, borderColor: colors.border, color: colors.text },
            ]}
          />

          <View style={styles.twoCol}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.label, { color: colors.textSecondary }]}>Workday Start</Text>
              <TextInput
                value={workdayStart}
                onChangeText={setWorkdayStart}
                style={[
                  styles.input,
                  {
                    backgroundColor: colors.surfaceSubtle,
                    borderColor: colors.border,
                    color: colors.text,
                  },
                ]}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.label, { color: colors.textSecondary }]}>Workday End</Text>
              <TextInput
                value={workdayEnd}
                onChangeText={setWorkdayEnd}
                style={[
                  styles.input,
                  {
                    backgroundColor: colors.surfaceSubtle,
                    borderColor: colors.border,
                    color: colors.text,
                  },
                ]}
              />
            </View>
          </View>
        </Card>

        <Card>
          <Text style={[styles.sectionTitle, { color: colors.text }]}>
            📧 Reminders, Email &amp; Privacy
          </Text>
          <View
            style={[
              styles.emailInfoBox,
              { backgroundColor: colors.bentoSkyBg, borderColor: colors.border },
            ]}
          >
            <Text style={[styles.emailInfoLabel, { color: colors.textSecondary }]}>
              Reminder Email (Your Login Account)
            </Text>
            <Text style={[styles.emailInfoValue, { color: colors.text }]}>
              {user?.email ?? "Not signed in"}
            </Text>
          </View>

          <View style={styles.switchRow}>
            <Text style={[styles.switchLabel, { color: colors.text }]}>
              Send Task Reminders to My Email
            </Text>
            <Switch
              value={emailRemindersEnabled}
              onValueChange={setEmailRemindersEnabled}
              trackColor={{ true: colors.primary, false: colors.borderStrong }}
            />
          </View>

          <Text style={[styles.label, { color: colors.textSecondary }]}>
            Default Reminder Channel
          </Text>
          <View style={styles.channelRow}>
            {(["both", "email", "push"] as const).map((ch) => {
              const active = defaultChannel === ch;
              return (
                <TouchableOpacity
                  key={ch}
                  onPress={() => setDefaultChannel(ch)}
                  style={[
                    styles.channelPill,
                    {
                      backgroundColor: active ? colors.primary : colors.surfaceSubtle,
                      borderColor: active ? colors.primary : colors.border,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.channelText,
                      { color: active ? "#FFFFFF" : colors.textSecondary },
                    ]}
                  >
                    {ch === "both" ? "Email + Push" : ch.toUpperCase()}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <View style={styles.switchRow}>
            <Text style={[styles.switchLabel, { color: colors.text }]}>Respect Quiet Hours</Text>
            <Switch
              value={quietEnabled}
              onValueChange={setQuietEnabled}
              trackColor={{ true: colors.primary, false: colors.borderStrong }}
            />
          </View>
          <View style={styles.twoCol}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.label, { color: colors.textSecondary }]}>Quiet Start</Text>
              <TextInput
                value={quietStart}
                onChangeText={setQuietStart}
                style={[
                  styles.input,
                  {
                    backgroundColor: colors.surfaceSubtle,
                    borderColor: colors.border,
                    color: colors.text,
                  },
                ]}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.label, { color: colors.textSecondary }]}>Quiet End</Text>
              <TextInput
                value={quietEnd}
                onChangeText={setQuietEnd}
                style={[
                  styles.input,
                  {
                    backgroundColor: colors.surfaceSubtle,
                    borderColor: colors.border,
                    color: colors.text,
                  },
                ]}
              />
            </View>
          </View>
          <View style={styles.switchRow}>
            <Text style={[styles.switchLabel, { color: colors.text }]}>
              Generic Lock-Screen Notifications
            </Text>
            <Switch
              value={genericLockscreen}
              onValueChange={setGenericLockscreen}
              trackColor={{ true: colors.primary, false: colors.borderStrong }}
            />
          </View>

          <Button
            title="Save Preferences"
            onPress={handleSavePreferences}
            loading={saving}
            style={{ marginTop: 14 }}
          />
          <Button
            title={`📧 Send Test Reminder to ${user?.email ?? "My Email"}`}
            variant="coral"
            onPress={handleSendTestEmail}
            loading={testingEmail}
            style={{ marginTop: 8 }}
          />
          <Button
            title="Configure Notification Permissions"
            variant="secondary"
            onPress={handleEnableNotifications}
            style={{ marginTop: 8 }}
          />
        </Card>

        <Card>
          <Text style={[styles.sectionTitle, { color: colors.text }]}>External Calendar Sync</Text>
          {calendars.length === 0 ? (
            <Button
              title="Connect & Sync Calendar"
              variant="secondary"
              onPress={handleConnectMockCalendar}
            />
          ) : (
            calendars.map((c) => (
              <View key={c.id} style={styles.calRow}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.calTitle, { color: colors.text }]}>
                    {c.provider.toUpperCase()} ({c.adapter_mode})
                  </Text>
                  <Text style={[styles.calSub, { color: colors.textSecondary }]}>
                    {c.external_account_email}
                  </Text>
                </View>
                <Badge label={c.status} bg={colors.mintLight} color={colors.mintDark} />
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
          <Text style={[styles.sectionTitle, { color: colors.text }]}>Insights & Data Rights</Text>
          <Button
            title="Open Full Productivity Analytics"
            variant="mint"
            onPress={() => router.push("/analytics")}
          />
          <Button
            title="Export My Data (JSON)"
            variant="secondary"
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
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  scrollContent: {
    padding: 18,
    paddingTop: 48,
    paddingBottom: 108,
    maxWidth: 640,
    width: "100%",
    alignSelf: "center",
  },
  profileHero: { alignItems: "center", marginBottom: 16 },
  avatarRing: {
    width: 106,
    height: 106,
    borderRadius: 53,
    padding: 4,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarInner: {
    width: 98,
    height: 98,
    borderRadius: 49,
    alignItems: "center",
    justifyContent: "center",
  },
  profileName: { fontSize: 22, fontWeight: "900", marginTop: 10 },
  profileMeta: { fontSize: 13, fontWeight: "800", marginTop: 2 },
  profileEmail: { fontSize: 12, marginTop: 2 },
  ringsRow: { flexDirection: "row", justifyContent: "space-between", marginTop: 4 },
  sectionTitle: { fontSize: 16, fontWeight: "900", marginBottom: 10 },
  label: {
    fontSize: 11,
    fontWeight: "800",
    textTransform: "uppercase",
    letterSpacing: 0.4,
    marginTop: 10,
    marginBottom: 4,
  },
  input: { borderRadius: 14, borderWidth: 1, padding: 11, fontSize: 14 },
  twoCol: { flexDirection: "row", gap: 10 },
  switchRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: 10,
  },
  switchLabel: { flex: 1, fontSize: 14, fontWeight: "600", marginRight: 8 },
  calRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  calTitle: { fontSize: 14, fontWeight: "800" },
  calSub: { fontSize: 12 },
  successText: { fontWeight: "700", fontSize: 13 },
  emailInfoBox: {
    borderRadius: 16,
    padding: 12,
    borderWidth: 1,
    marginBottom: 8,
  },
  emailInfoLabel: { fontSize: 11, fontWeight: "800", textTransform: "uppercase" },
  emailInfoValue: { fontSize: 15, fontWeight: "900", marginTop: 2 },
  channelRow: { flexDirection: "row", gap: 8, marginBottom: 6 },
  channelPill: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 999,
    borderWidth: 1,
    alignItems: "center",
  },
  channelText: { fontSize: 12, fontWeight: "800" },
});
