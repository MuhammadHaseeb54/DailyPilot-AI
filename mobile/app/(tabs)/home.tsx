import React, { useCallback, useEffect, useState } from "react";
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
import { Card } from "../../src/components/Card";
import {
  EmptyView,
  ErrorBanner,
  LoadingView,
  OfflineBanner,
} from "../../src/components/StateViews";
import { TaskModal, type TaskFormValues } from "../../src/components/TaskModal";
import { useAuth } from "../../src/context/AuthContext";
import { apiClient } from "../../src/services/apiClient";
import { daypilotApi } from "../../src/services/daypilotApi";
import { getQueuedMutations } from "../../src/services/offlineQueue";
import { Colors, PriorityColors, StatusColors } from "../../src/theme/colors";
import type { DailyInsight, DaySchedule } from "../../src/types/api";

export default function HomeDashboardScreen() {
  const { user } = useAuth();
  const [schedule, setSchedule] = useState<DaySchedule | null>(null);
  const [insight, setInsight] = useState<DailyInsight | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [queuedCount, setQueuedCount] = useState(0);
  const [modalOpen, setModalOpen] = useState(false);

  const loadData = useCallback(async () => {
    try {
      setError(null);
      const [sched, daily] = await Promise.all([
        daypilotApi.getDaySchedule(),
        daypilotApi.getDailyInsights(),
      ]);
      setSchedule(sched);
      setInsight(daily);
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

  const nextTask = schedule?.items.find((i) => i.occurrence_status === "planned");
  const todayLabel = new Date().toLocaleDateString(undefined, {
    weekday: "long",
    month: "long",
    day: "numeric",
  });

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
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
      <Text style={styles.dateText}>{todayLabel}</Text>
      <Text style={styles.greeting}>Hello, {user?.display_name ?? "Pilot"}</Text>

      {apiClient.isOffline || queuedCount > 0 ? (
        <OfflineBanner queuedCount={queuedCount} onSync={handleSyncOffline} />
      ) : null}

      {error ? <ErrorBanner message={error} onRetry={loadData} /> : null}

      {/* Daily Progress Summary */}
      <Card style={styles.progressCard}>
        <View style={styles.rowBetween}>
          <View>
            <Text style={styles.progressLabel}>Today&apos;s Completion Rate</Text>
            <Text style={styles.progressRate}>{insight?.completion_rate ?? 0}%</Text>
            <Text style={styles.progressMeta}>
              {insight?.completed_count ?? 0} completed • {insight?.missed_count ?? 0} missed •{" "}
              {insight?.total_scheduled ?? 0} scheduled
            </Text>
          </View>
          <Button
            title="Analytics"
            variant="secondary"
            onPress={() => router.push("/analytics")}
          />
        </View>
      </Card>

      {/* Quick Actions */}
      <View style={styles.actionRow}>
        <Button title="+ Quick Task" onPress={() => setModalOpen(true)} style={{ flex: 1 }} />
        <Button
          title="Ask DayPilot AI"
          variant="secondary"
          onPress={() => router.push("/(tabs)/assistant")}
          style={{ flex: 1 }}
        />
      </View>

      {/* Next Upcoming Task */}
      <Text style={styles.sectionTitle}>Next Upcoming Task</Text>
      {nextTask ? (
        <Card>
          <View style={styles.rowBetween}>
            <Text style={styles.taskTitle}>{nextTask.task_title}</Text>
            <Badge
              label={nextTask.priority}
              bg={PriorityColors[nextTask.priority]?.bg}
              color={PriorityColors[nextTask.priority]?.text}
            />
          </View>
          <Text style={styles.timeText}>
            {new Date(nextTask.start_time).toLocaleTimeString([], {
              hour: "2-digit",
              minute: "2-digit",
            })}{" "}
            –{" "}
            {new Date(nextTask.end_time).toLocaleTimeString([], {
              hour: "2-digit",
              minute: "2-digit",
            })}
          </Text>
          <Button
            title="Submit Check-in"
            variant="ghost"
            onPress={() => router.push(`/checkin/${nextTask.occurrence_id}`)}
            style={{ marginTop: 10 }}
          />
        </Card>
      ) : (
        <EmptyView
          title="No upcoming scheduled tasks"
          subtitle="Create a task or ask DayPilot AI to generate today's smart schedule."
          actionTitle="Plan Today's Schedule"
          onAction={() => router.push("/(tabs)/schedule")}
        />
      )}

      {/* Today's Timeline */}
      <Text style={styles.sectionTitle}>Today&apos;s Timeline</Text>
      {schedule && schedule.items.length > 0 ? (
        schedule.items.map((item) => {
          const st = StatusColors[item.occurrence_status] ?? StatusColors.planned;
          return (
            <TouchableOpacity
              key={item.schedule_item_id}
              onPress={() => router.push(`/checkin/${item.occurrence_id}`)}
            >
              <Card>
                <View style={styles.rowBetween}>
                  <Text style={styles.taskTitle}>{item.task_title}</Text>
                  <Badge label={item.occurrence_status.replace("_", " ")} bg={st.bg} color={st.text} />
                </View>
                <Text style={styles.timeText}>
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
              </Card>
            </TouchableOpacity>
          );
        })
      ) : (
        <Text style={styles.muted}>Your timeline is currently open.</Text>
      )}

      <TaskModal
        visible={modalOpen}
        onClose={() => setModalOpen(false)}
        onSubmit={handleQuickCreate}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  dateText: { fontSize: 13, fontWeight: "600", color: Colors.textMuted },
  greeting: { fontSize: 26, fontWeight: "800", color: Colors.text, marginBottom: 14 },
  progressCard: { backgroundColor: Colors.primaryLight, borderColor: Colors.primary },
  progressLabel: { fontSize: 12, fontWeight: "700", color: Colors.primaryDark },
  progressRate: { fontSize: 32, fontWeight: "900", color: Colors.primaryDark },
  progressMeta: { fontSize: 12, color: Colors.primaryDark, marginTop: 2 },
  rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  actionRow: { flexDirection: "row", gap: 10, marginBottom: 16 },
  sectionTitle: { fontSize: 16, fontWeight: "800", color: Colors.text, marginBottom: 8, marginTop: 4 },
  taskTitle: { fontSize: 15, fontWeight: "700", color: Colors.text, flex: 1 },
  timeText: { fontSize: 13, color: Colors.textSecondary, marginTop: 4 },
  muted: { color: Colors.textMuted, fontSize: 13 },
});
