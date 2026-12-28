import React, { useCallback, useEffect, useState } from "react";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import {
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { router } from "expo-router";

import { Badge } from "../../src/components/Badge";
import { Button } from "../../src/components/Button";
import { WeeklyPillBarChart } from "../../src/components/Charts";
import { PilotMascot } from "../../src/components/PilotMascot";
import {
  EmptyView,
  ErrorBanner,
  LoadingView,
  OfflineBanner,
} from "../../src/components/StateViews";
import { TaskModal, type TaskFormValues } from "../../src/components/TaskModal";
import { useAuth } from "../../src/context/AuthContext";
import { useTheme } from "../../src/context/ThemeContext";
import { apiClient } from "../../src/services/apiClient";
import { daypilotApi } from "../../src/services/daypilotApi";
import { getQueuedMutations } from "../../src/services/offlineQueue";
import { PALETTE_OPTIONS } from "../../src/theme/palettes";
import type { DailyInsight, DaySchedule, WeeklyInsight } from "../../src/types/api";

export default function HomeDashboardScreen() {
  const { user } = useAuth();
  const {
    colors,
    gradients,
    priorityColors,
    statusColors,
    shadows,
    mode,
    palette,
    cycleMode,
    setPalette,
  } = useTheme();

  const [schedule, setSchedule] = useState<DaySchedule | null>(null);
  const [insight, setInsight] = useState<DailyInsight | null>(null);
  const [weekly, setWeekly] = useState<WeeklyInsight | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [queuedCount, setQueuedCount] = useState(0);
  const [modalOpen, setModalOpen] = useState(false);

  const loadData = useCallback(async () => {
    try {
      setError(null);
      const [sched, daily, week] = await Promise.all([
        daypilotApi.getDaySchedule(),
        daypilotApi.getDailyInsights(),
        daypilotApi.getWeeklyInsights(),
      ]);
      setSchedule(sched);
      setInsight(daily);
      setWeekly(week);
      const queued = await getQueuedMutations();
      setQueuedCount(queued.length);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load dashboard.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleQuickCreate = async (values: TaskFormValues) => {
    const todayIso = new Date().toISOString().slice(0, 10);
    const scheduled_start = values.schedule_now
      ? new Date(`${todayIso}T${values.start_hour || "10:00"}:00`).toISOString()
      : undefined;

    await daypilotApi.createTask({
      title: values.title,
      description: values.description || undefined,
      category: values.category,
      priority: values.priority,
      estimated_minutes: values.estimated_minutes,
      is_fixed: values.is_fixed,
      scheduled_start,
      create_default_reminder: values.create_default_reminder,
      reminder_channel: values.reminder_channel,
      recurrence: values.recurring
        ? { frequency: values.frequency, interval: 1, max_occurrences: 7 }
        : undefined,
    });
    await loadData();
  };

  const handleSyncOffline = async () => {
    await apiClient.syncOfflineQueue();
    await loadData();
  };

  if (loading) return <LoadingView message="Preparing your daily cockpit..." />;

  const completedToday = insight?.completed_count ?? 0;
  const scheduledToday = insight?.total_scheduled ?? 0;
  const streakDays = weekly?.consistency_streak_days ?? 0;
  const xpPoints = (weekly?.total_completed ?? 0) * 50 + streakDays * 25;
  const totalScheduledMins =
    schedule?.items.reduce((acc, item) => {
      const diff = (new Date(item.end_time).getTime() - new Date(item.start_time).getTime()) / 60000;
      return acc + Math.max(0, Math.round(diff));
    }, 0) ?? 0;
  const focusHrs = Math.floor(totalScheduledMins / 60);
  const focusRemMins = totalScheduledMins % 60;

  const greetingText = (() => {
    const h = new Date().getHours();
    if (h < 12) return "Good morning,";
    if (h < 18) return "Good afternoon,";
    return "Good evening,";
  })();

  const upcomingItems = schedule?.items.filter((i) => i.occurrence_status === "planned") ?? [];

  return (
    <LinearGradient colors={gradients.pageBg} style={{ flex: 1 }}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              loadData();
            }}
          />
        }
      >
        {/* Top Greeting, Quick Mode Toggle & XP Star Pill */}
        <View style={styles.topHeader}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.greetingSub, { color: colors.textSecondary }]}>
              {greetingText}
            </Text>
            <Text style={[styles.greetingName, { color: colors.text }]}>
              {user?.display_name ?? "Pilot"}!
            </Text>
          </View>

          <TouchableOpacity
            onPress={cycleMode}
            style={[
              styles.iconCircle,
              { backgroundColor: colors.surface, borderColor: colors.border },
              shadows.card,
            ]}
          >
            <Ionicons
              name={mode === "dark" ? "moon" : mode === "light" ? "sunny" : "phone-portrait"}
              size={18}
              color={colors.primary}
            />
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => router.push("/analytics")}
            style={[
              styles.pointsPill,
              { backgroundColor: colors.amberLight, borderColor: colors.amber },
              shadows.card,
            ]}
          >
            <Ionicons name="star" size={15} color={colors.amber} />
            <Text style={[styles.pointsText, { color: colors.warning }]}>{xpPoints} pts</Text>
          </TouchableOpacity>

          <TouchableOpacity onPress={() => router.push("/(tabs)/profile")}>
            <LinearGradient
              colors={gradients.primaryButton}
              style={[styles.avatarCircle, shadows.card]}
            >
              <Text style={styles.avatarLetter}>
                {(user?.display_name ?? "P")[0].toUpperCase()}
              </Text>
            </LinearGradient>
          </TouchableOpacity>
        </View>

        {/* Live Color Palette Strip */}
        <View style={styles.paletteStrip}>
          <Text style={[styles.paletteStripLabel, { color: colors.textSecondary }]}>
            Theme ({mode}):
          </Text>
          <View style={styles.swatchRow}>
            {PALETTE_OPTIONS.map((p) => {
              const active = palette === p.id;
              return (
                <TouchableOpacity
                  key={p.id}
                  onPress={() => setPalette(p.id)}
                  style={[
                    styles.swatchPill,
                    {
                      backgroundColor: colors.surface,
                      borderColor: active ? colors.primary : colors.border,
                      borderWidth: active ? 2 : 1,
                    },
                  ]}
                >
                  <LinearGradient
                    colors={[p.swatches[0], p.swatches[1], p.swatches[2]]}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 0 }}
                    style={styles.swatchMini}
                  />
                  <Text style={[styles.swatchName, { color: colors.text }]}>{p.name}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        {apiClient.isOffline || queuedCount > 0 ? (
          <OfflineBanner queuedCount={queuedCount} onSync={handleSyncOffline} />
        ) : null}

        {error ? <ErrorBanner message={error} onRetry={loadData} /> : null}

        {/* Multi-Hue Gradient Companion Hero Card */}
        <LinearGradient
          colors={gradients.heroCard}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={[styles.companionCard, { borderColor: colors.borderStrong }, shadows.card]}
        >
          <View style={{ flex: 1, paddingRight: 8 }}>
            <View style={[styles.speechPill, { backgroundColor: colors.surface }]}>
              <Text style={[styles.speechText, { color: colors.primary }]}>
                {completedToday > 0 ? "You're doing awesome! 🎉" : "Ready to crush today? ✨"}
              </Text>
            </View>
            <Text style={[styles.goalHeadline, { color: colors.text }]}>
              {scheduledToday === 0
                ? "Let's plan your day"
                : `${completedToday}/${scheduledToday} tasks completed`}
            </Text>
            <Text style={[styles.goalSub, { color: colors.textSecondary }]}>
              {upcomingItems.length > 0
                ? `Next up: ${upcomingItems[0].task_title}`
                : "Ask DayPilot AI to build an optimal schedule."}
            </Text>
            <View style={styles.heroBtnRow}>
              <TouchableOpacity
                onPress={() => router.push("/(tabs)/assistant")}
                style={[styles.miniWhiteBtn, { backgroundColor: colors.surface }]}
              >
                <Text style={[styles.miniWhiteBtnText, { color: colors.primary }]}>✨ Ask AI</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => router.push("/(tabs)/schedule")}
                style={[styles.miniSoftBtn, { backgroundColor: colors.primary }]}
              >
                <Text style={styles.miniSoftBtnText}>Timeline</Text>
              </TouchableOpacity>
            </View>
          </View>
          <PilotMascot mood={completedToday > 0 ? "celebrate" : "happy"} size={96} />
        </LinearGradient>

        {/* Coral-Pink Gradient CTA Pill */}
        <Button
          title="+ New Task"
          variant="coral"
          onPress={() => setModalOpen(true)}
          style={{ marginBottom: 16 }}
        />

        {/* Vibrant Gradient AI Summary & Weekly Overview Card */}
        <LinearGradient
          colors={gradients.aiBanner}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={[styles.weeklyGradientCard, shadows.card]}
        >
          <View style={styles.bannerTopRow}>
            <TouchableOpacity onPress={() => router.push("/analytics")} style={{ flex: 1 }}>
              <Text style={styles.bannerTitle}>AI Summary ›</Text>
              <Text style={styles.bannerSub}>from your recent activity</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => router.push("/(tabs)/assistant")}
              style={styles.quickAiPill}
            >
              <Text style={styles.quickAiText}>✨ Quick AI</Text>
            </TouchableOpacity>
          </View>

          <View style={[styles.weeklyWhiteInner, { backgroundColor: colors.surface }]}>
            <View style={styles.innerHeaderRow}>
              <Text style={[styles.innerTitle, { color: colors.text }]}>Weekly Overview</Text>
              <TouchableOpacity onPress={() => router.push("/analytics")}>
                <Text style={[styles.moreLink, { color: colors.primary }]}>More ›</Text>
              </TouchableOpacity>
            </View>
            {weekly && weekly.daily_trends.length > 0 ? (
              <WeeklyPillBarChart trends={weekly.daily_trends} />
            ) : (
              <Text style={[styles.muted, { color: colors.textMuted }]}>
                Complete check-ins to populate your 7-day trend.
              </Text>
            )}
          </View>
        </LinearGradient>

        {/* Colorful Multi-Hue 2x2 Daily Check-in Bento Grid */}
        <Text style={[styles.sectionTitle, { color: colors.text }]}>Daily check-in</Text>
        <View style={styles.bentoGrid}>
          <View
            style={[
              styles.bentoCard,
              { backgroundColor: colors.bentoPurpleBg, borderColor: colors.border },
              shadows.card,
            ]}
          >
            <View style={styles.bentoIconRow}>
              <View style={[styles.bentoIconDot, { backgroundColor: colors.primary }]}>
                <Ionicons name="time" size={13} color="#FFFFFF" />
              </View>
              <Text style={[styles.bentoLabel, { color: colors.textSecondary }]}>Focus</Text>
            </View>
            <Text style={[styles.bentoValue, { color: colors.text }]}>
              {focusHrs}h {focusRemMins}m
            </Text>
          </View>

          <View
            style={[
              styles.bentoCard,
              { backgroundColor: colors.bentoMintBg, borderColor: colors.border },
              shadows.card,
            ]}
          >
            <View style={styles.bentoIconRow}>
              <View style={[styles.bentoIconDot, { backgroundColor: colors.mint }]}>
                <Ionicons name="checkmark-done" size={13} color="#FFFFFF" />
              </View>
              <Text style={[styles.bentoLabel, { color: colors.textSecondary }]}>Tasks</Text>
            </View>
            <Text style={[styles.bentoValue, { color: colors.text }]}>
              {scheduledToday} scheduled
            </Text>
          </View>

          <View
            style={[
              styles.bentoCard,
              { backgroundColor: colors.bentoCoralBg, borderColor: colors.border },
              shadows.card,
            ]}
          >
            <View style={styles.bentoIconRow}>
              <View style={[styles.bentoIconDot, { backgroundColor: colors.coral }]}>
                <Ionicons name="heart" size={13} color="#FFFFFF" />
              </View>
              <Text style={[styles.bentoLabel, { color: colors.textSecondary }]}>Completion</Text>
            </View>
            <Text style={[styles.bentoValue, { color: colors.text }]}>
              {insight?.completion_rate ?? 0}%
            </Text>
            <View style={[styles.miniTrack, { backgroundColor: colors.surface }]}>
              <LinearGradient
                colors={gradients.coralCta}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={[styles.miniFill, { width: `${Math.min(100, insight?.completion_rate ?? 0)}%` }]}
              />
            </View>
          </View>

          <View
            style={[
              styles.bentoCard,
              { backgroundColor: colors.bentoAmberBg, borderColor: colors.border },
              shadows.card,
            ]}
          >
            <View style={styles.bentoIconRow}>
              <View style={[styles.bentoIconDot, { backgroundColor: colors.amber }]}>
                <Ionicons name="flame" size={13} color="#FFFFFF" />
              </View>
              <Text style={[styles.bentoLabel, { color: colors.textSecondary }]}>Streak</Text>
            </View>
            <Text style={[styles.bentoValue, { color: colors.text }]}>{streakDays} days</Text>
          </View>
        </View>

        {/* Today's Timeline */}
        <View style={styles.sectionRow}>
          <Text style={[styles.sectionTitle, { color: colors.text }]}>Today&apos;s Timeline</Text>
          <TouchableOpacity onPress={() => router.push("/(tabs)/schedule")}>
            <Text style={[styles.seeAll, { color: colors.primary }]}>See All</Text>
          </TouchableOpacity>
        </View>

        {schedule && schedule.items.length > 0 ? (
          schedule.items.map((item) => {
            const pCol = priorityColors[item.priority] ?? priorityColors.medium;
            const sCol = statusColors[item.occurrence_status] ?? statusColors.planned;
            return (
              <TouchableOpacity
                key={item.schedule_item_id}
                activeOpacity={0.85}
                onPress={() => router.push(`/checkin/${item.occurrence_id}`)}
                style={[
                  styles.pastelTaskCard,
                  { backgroundColor: pCol.cardBg, borderColor: colors.border },
                  shadows.card,
                ]}
              >
                <View style={[styles.leftStrip, { backgroundColor: pCol.strip }]} />
                <View style={{ flex: 1 }}>
                  <View style={styles.rowBetween}>
                    <Text style={[styles.taskTitle, { color: colors.text }]}>{item.task_title}</Text>
                    <Badge
                      label={item.occurrence_status.replace("_", " ")}
                      bg={sCol.bg}
                      color={sCol.text}
                    />
                  </View>
                  <Text style={[styles.taskMeta, { color: colors.textSecondary }]}>
                    {new Date(item.start_time).toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}{" "}
                    –{" "}
                    {new Date(item.end_time).toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}{" "}
                    • {item.category}
                  </Text>
                </View>
                <LinearGradient colors={gradients.primaryButton} style={styles.checkOrb}>
                  <Ionicons
                    name={item.occurrence_status === "completed" ? "checkmark" : "arrow-forward"}
                    size={18}
                    color="#FFFFFF"
                  />
                </LinearGradient>
              </TouchableOpacity>
            );
          })
        ) : (
          <EmptyView
            title="Your timeline is clear"
            subtitle="Add a task or let DayPilot AI generate a smart daily schedule for you."
            actionTitle="Plan Today"
            onAction={() => router.push("/(tabs)/schedule")}
          />
        )}

        <TaskModal
          visible={modalOpen}
          onClose={() => setModalOpen(false)}
          onSubmit={handleQuickCreate}
        />
      </ScrollView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  scrollContent: {
    padding: 18,
    paddingTop: 46,
    paddingBottom: 108,
    maxWidth: 640,
    width: "100%",
    alignSelf: "center",
  },
  topHeader: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 12 },
  greetingSub: { fontSize: 13, fontWeight: "700" },
  greetingName: { fontSize: 25, fontWeight: "900", letterSpacing: -0.4 },
  iconCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
  },
  pointsPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
  },
  pointsText: { fontSize: 12, fontWeight: "900" },
  avatarCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarLetter: { color: "#FFFFFF", fontSize: 16, fontWeight: "900" },
  paletteStrip: { marginBottom: 14 },
  paletteStripLabel: { fontSize: 11, fontWeight: "800", textTransform: "uppercase", marginBottom: 6 },
  swatchRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  swatchPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
  swatchMini: { width: 18, height: 12, borderRadius: 6 },
  swatchName: { fontSize: 12, fontWeight: "800" },
  companionCard: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 28,
    padding: 18,
    marginBottom: 14,
    borderWidth: 1,
  },
  speechPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    alignSelf: "flex-start",
    marginBottom: 6,
  },
  speechText: { fontSize: 11, fontWeight: "800" },
  goalHeadline: { fontSize: 18, fontWeight: "900" },
  goalSub: { fontSize: 12, marginTop: 3 },
  heroBtnRow: { flexDirection: "row", gap: 8, marginTop: 12 },
  miniWhiteBtn: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999 },
  miniWhiteBtnText: { fontSize: 12, fontWeight: "800" },
  miniSoftBtn: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999 },
  miniSoftBtnText: { fontSize: 12, fontWeight: "800", color: "#FFFFFF" },
  weeklyGradientCard: { borderRadius: 28, padding: 16, marginBottom: 18 },
  bannerTopRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 12,
  },
  bannerTitle: { fontSize: 17, fontWeight: "900", color: "#FFFFFF" },
  bannerSub: { fontSize: 12, color: "rgba(255,255,255,0.88)", marginTop: 2 },
  quickAiPill: {
    backgroundColor: "rgba(255,255,255,0.24)",
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
  },
  quickAiText: { fontSize: 12, fontWeight: "800", color: "#FFFFFF" },
  weeklyWhiteInner: { borderRadius: 22, padding: 14 },
  innerHeaderRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 6,
  },
  innerTitle: { fontSize: 14, fontWeight: "800" },
  moreLink: { fontSize: 12, fontWeight: "800" },
  sectionRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 10,
    marginTop: 6,
  },
  sectionTitle: { fontSize: 17, fontWeight: "900", marginBottom: 10 },
  seeAll: { fontSize: 13, fontWeight: "800" },
  bentoGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginBottom: 16 },
  bentoCard: { width: "48%", borderRadius: 22, padding: 14, borderWidth: 1 },
  bentoIconRow: { flexDirection: "row", alignItems: "center", gap: 7, marginBottom: 6 },
  bentoIconDot: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  bentoLabel: { fontSize: 12, fontWeight: "800" },
  bentoValue: { fontSize: 19, fontWeight: "900" },
  miniTrack: { height: 7, borderRadius: 4, marginTop: 8, overflow: "hidden" },
  miniFill: { height: "100%", borderRadius: 4 },
  pastelTaskCard: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 22,
    padding: 14,
    marginBottom: 10,
    gap: 12,
    borderWidth: 1,
  },
  leftStrip: { width: 5, height: 44, borderRadius: 4 },
  rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 6 },
  taskTitle: { fontSize: 15, fontWeight: "800", flex: 1 },
  taskMeta: { fontSize: 12, marginTop: 4, fontWeight: "600" },
  checkOrb: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  muted: { fontSize: 13, paddingVertical: 8 },
});
