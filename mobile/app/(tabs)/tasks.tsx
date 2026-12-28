import React, { useCallback, useEffect, useState } from "react";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import {
  Alert,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { router } from "expo-router";

import { Badge } from "../../src/components/Badge";
import { EmptyView, ErrorBanner, LoadingView } from "../../src/components/StateViews";
import { TaskModal, type TaskFormValues } from "../../src/components/TaskModal";
import { WeekDayStrip } from "../../src/components/WeekDayStrip";
import { useTheme } from "../../src/context/ThemeContext";
import { daypilotApi } from "../../src/services/daypilotApi";
import type { TaskItem, TaskPriority } from "../../src/types/api";

const PRIORITY_FILTERS: Array<TaskPriority | "all"> = ["all", "urgent", "high", "medium", "low"];

export default function TasksScreen() {
  const { colors, gradients, priorityColors, statusColors, categoryColors, shadows } = useTheme();
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [search, setSearch] = useState("");
  const [priorityFilter, setPriorityFilter] = useState<TaskPriority | "all">("all");
  const [dayOffset, setDayOffset] = useState(0);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<TaskItem | null>(null);

  const loadTasks = useCallback(async () => {
    try {
      setError(null);
      const data = await daypilotApi.listTasks({
        priority: priorityFilter === "all" ? undefined : priorityFilter,
        search: search.trim() || undefined,
      });
      setTasks(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load tasks.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [priorityFilter, search]);

  useEffect(() => {
    loadTasks();
  }, [loadTasks]);

  const handleSaveTask = async (values: TaskFormValues) => {
    if (editingTask) {
      await daypilotApi.updateTask(editingTask.id, {
        title: values.title,
        description: values.description || undefined,
        category: values.category,
        priority: values.priority,
        estimated_minutes: values.estimated_minutes,
        is_fixed: values.is_fixed,
      });
    } else {
      const targetDate = new Date();
      targetDate.setDate(targetDate.getDate() + dayOffset);
      const dateIso = targetDate.toISOString().slice(0, 10);
      const scheduled_start = values.schedule_now
        ? new Date(`${dateIso}T${values.start_hour || "10:00"}:00`).toISOString()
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
    }
    setEditingTask(null);
    await loadTasks();
  };

  const handleDeleteTask = (task: TaskItem) => {
    Alert.alert("Archive Task", `Archive "${task.title}" and cancel future reminders?`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Archive",
        style: "destructive",
        onPress: async () => {
          try {
            await daypilotApi.deleteTask(task.id);
            await loadTasks();
          } catch (e) {
            setError(e instanceof Error ? e.message : "Failed to archive task.");
          }
        },
      },
    ]);
  };

  if (loading) return <LoadingView message="Loading your tasks..." />;

  const monthTitle = new Date().toLocaleDateString(undefined, { month: "long", year: "numeric" });

  return (
    <LinearGradient colors={gradients.pageBg} style={{ flex: 1 }}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              loadTasks();
            }}
          />
        }
      >
        <View style={styles.headerRow}>
          <View>
            <Text style={[styles.monthLabel, { color: colors.textSecondary }]}>{monthTitle}</Text>
            <Text style={[styles.pageTitle, { color: colors.text }]}>To do ({tasks.length})</Text>
          </View>
          <TouchableOpacity
            onPress={() => {
              setEditingTask(null);
              setModalOpen(true);
            }}
          >
            <LinearGradient colors={gradients.coralCta} style={[styles.addCircle, shadows.orb]}>
              <Ionicons name="add" size={26} color="#FFFFFF" />
            </LinearGradient>
          </TouchableOpacity>
        </View>

        <WeekDayStrip selectedOffset={dayOffset} onSelectOffset={setDayOffset} />

        <View
          style={[
            styles.searchBar,
            { backgroundColor: colors.surface, borderColor: colors.border },
            shadows.card,
          ]}
        >
          <Ionicons name="search" size={18} color={colors.primary} />
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Search tasks by title..."
            placeholderTextColor={colors.textMuted}
            style={[styles.searchInput, { color: colors.text }]}
          />
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 14 }}>
          <View style={styles.filterRow}>
            {PRIORITY_FILTERS.map((p) => {
              const active = priorityFilter === p;
              const chipBg =
                active
                  ? p === "all"
                    ? colors.primary
                    : priorityColors[p].strip
                  : colors.surface;
              return (
                <TouchableOpacity
                  key={p}
                  onPress={() => setPriorityFilter(p)}
                  style={[
                    styles.chip,
                    { backgroundColor: chipBg, borderColor: active ? chipBg : colors.border },
                  ]}
                >
                  <Text
                    style={[
                      styles.chipText,
                      { color: active ? "#FFFFFF" : colors.textSecondary },
                    ]}
                  >
                    {p.toUpperCase()}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </ScrollView>

        {error ? <ErrorBanner message={error} onRetry={loadTasks} /> : null}

        {tasks.length === 0 ? (
          <EmptyView
            title="No tasks yet"
            subtitle="Tap the + button above or tell the AI Assistant what you want to accomplish."
            actionTitle="Create First Task"
            onAction={() => {
              setEditingTask(null);
              setModalOpen(true);
            }}
          />
        ) : (
          tasks.map((task) => {
            const pCol = priorityColors[task.priority] ?? priorityColors.medium;
            const sCol = statusColors[task.status] ?? statusColors.planned;
            const catCol = categoryColors[task.category] ?? {
              bg: colors.surfaceSubtle,
              text: colors.textSecondary,
            };
            const pts =
              task.priority === "urgent"
                ? 80
                : task.priority === "high"
                ? 60
                : task.priority === "medium"
                ? 40
                : 20;
            const firstOcc = task.occurrences[0];

            return (
              <View
                key={task.id}
                style={[
                  styles.taskCard,
                  { backgroundColor: pCol.cardBg, borderColor: colors.border },
                  shadows.card,
                ]}
              >
                <View style={[styles.leftBar, { backgroundColor: pCol.strip }]} />
                <View style={{ flex: 1 }}>
                  <View style={styles.topMetaRow}>
                    <Text style={[styles.ptsBadge, { color: colors.amber }]}>⭐ {pts} pts</Text>
                    <Badge label={task.priority} bg={pCol.bg} color={pCol.text} />
                    <Badge label={task.status.replace("_", " ")} bg={sCol.bg} color={sCol.text} />
                  </View>

                  <Text style={[styles.taskTitle, { color: colors.text }]}>{task.title}</Text>
                  {task.description ? (
                    <Text style={[styles.desc, { color: colors.textSecondary }]}>
                      {task.description}
                    </Text>
                  ) : null}

                  <View style={styles.tagRow}>
                    <Badge label={task.category} bg={catCol.bg} color={catCol.text} />
                    <Badge
                      label={`${task.estimated_minutes}m`}
                      bg={colors.surface}
                      color={colors.textSecondary}
                    />
                    {task.recurrence_rule ? (
                      <Badge
                        label={`Repeats ${task.recurrence_rule.frequency}`}
                        bg={colors.primaryLight}
                        color={colors.primaryDark}
                      />
                    ) : null}
                    {task.is_fixed ? <Badge label="Locked" /> : null}
                  </View>

                  <View style={styles.inlineActions}>
                    <TouchableOpacity
                      onPress={() => {
                        setEditingTask(task);
                        setModalOpen(true);
                      }}
                      style={[styles.smallActionPill, { backgroundColor: colors.primaryLight }]}
                    >
                      <Ionicons name="create-outline" size={14} color={colors.primaryDark} />
                      <Text style={[styles.smallActionText, { color: colors.primaryDark }]}>Edit</Text>
                    </TouchableOpacity>
                    {firstOcc ? (
                      <TouchableOpacity
                        onPress={() => router.push(`/checkin/${firstOcc.id}`)}
                        style={[styles.smallActionPill, { backgroundColor: colors.mintLight }]}
                      >
                        <Ionicons name="checkmark-circle-outline" size={14} color={colors.mintDark} />
                        <Text style={[styles.smallActionText, { color: colors.mintDark }]}>
                          Check-in
                        </Text>
                      </TouchableOpacity>
                    ) : null}
                    <TouchableOpacity
                      onPress={() => handleDeleteTask(task)}
                      style={[styles.smallActionPill, { backgroundColor: colors.dangerBg }]}
                    >
                      <Ionicons name="archive-outline" size={14} color={colors.danger} />
                      <Text style={[styles.smallActionText, { color: colors.danger }]}>Archive</Text>
                    </TouchableOpacity>
                  </View>
                </View>

                <TouchableOpacity
                  onPress={() =>
                    firstOcc
                      ? router.push(`/checkin/${firstOcc.id}`)
                      : (setEditingTask(task), setModalOpen(true))
                  }
                >
                  <LinearGradient
                    colors={task.status === "completed" ? gradients.mintCta : gradients.primaryButton}
                    style={styles.rightCheckBtn}
                  >
                    <Ionicons name="checkmark" size={20} color="#FFFFFF" />
                  </LinearGradient>
                </TouchableOpacity>
              </View>
            );
          })
        )}
      </ScrollView>

      <TaskModal
        visible={modalOpen}
        initialTask={editingTask}
        onClose={() => {
          setModalOpen(false);
          setEditingTask(null);
        }}
        onSubmit={handleSaveTask}
      />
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
  headerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 14,
  },
  monthLabel: { fontSize: 13, fontWeight: "700" },
  pageTitle: { fontSize: 26, fontWeight: "900" },
  addCircle: { width: 46, height: 46, borderRadius: 23, alignItems: "center", justifyContent: "center" },
  searchBar: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 8,
    borderWidth: 1,
    marginBottom: 12,
  },
  searchInput: { flex: 1, fontSize: 14 },
  filterRow: { flexDirection: "row", gap: 8 },
  chip: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 999, borderWidth: 1 },
  chipText: { fontSize: 12, fontWeight: "800" },
  taskCard: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 24,
    padding: 14,
    marginBottom: 12,
    gap: 12,
    borderWidth: 1,
  },
  leftBar: { width: 5, alignSelf: "stretch", borderRadius: 4 },
  topMetaRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6, marginBottom: 4 },
  ptsBadge: { fontSize: 12, fontWeight: "900" },
  taskTitle: { fontSize: 16, fontWeight: "800" },
  desc: { fontSize: 13, marginTop: 3 },
  tagRow: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 8 },
  inlineActions: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 10 },
  smallActionPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
  smallActionText: { fontSize: 12, fontWeight: "800" },
  rightCheckBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },
});
