import React, { useCallback, useEffect, useState } from "react";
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

import { Badge } from "../../src/components/Badge";
import { Button } from "../../src/components/Button";
import { Card } from "../../src/components/Card";
import { EmptyView, ErrorBanner, LoadingView } from "../../src/components/StateViews";
import { TaskModal, type TaskFormValues } from "../../src/components/TaskModal";
import { daypilotApi } from "../../src/services/daypilotApi";
import { Colors, PriorityColors, StatusColors } from "../../src/theme/colors";
import type { TaskItem, TaskPriority } from "../../src/types/api";

const PRIORITY_FILTERS: Array<TaskPriority | "all"> = ["all", "urgent", "high", "medium", "low"];

export default function TasksScreen() {
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [search, setSearch] = useState("");
  const [priorityFilter, setPriorityFilter] = useState<TaskPriority | "all">("all");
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

  return (
    <View style={styles.container}>
      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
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
        <View style={styles.topRow}>
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Search tasks..."
            style={styles.searchInput}
          />
          <Button
            title="+ New"
            onPress={() => {
              setEditingTask(null);
              setModalOpen(true);
            }}
          />
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 12 }}>
          <View style={styles.filterRow}>
            {PRIORITY_FILTERS.map((p) => (
              <TouchableOpacity
                key={p}
                onPress={() => setPriorityFilter(p)}
                style={[styles.chip, priorityFilter === p && styles.chipActive]}
              >
                <Text style={[styles.chipText, priorityFilter === p && styles.chipTextActive]}>
                  {p.toUpperCase()}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </ScrollView>

        {error ? <ErrorBanner message={error} onRetry={loadTasks} /> : null}

        {tasks.length === 0 ? (
          <EmptyView
            title="No tasks found"
            subtitle="Add a task manually or describe your day to the AI Assistant."
            actionTitle="Create First Task"
            onAction={() => {
              setEditingTask(null);
              setModalOpen(true);
            }}
          />
        ) : (
          tasks.map((task) => {
            const pCol = PriorityColors[task.priority] ?? PriorityColors.medium;
            const sCol = StatusColors[task.status] ?? StatusColors.planned;
            return (
              <Card key={task.id}>
                <View style={styles.rowBetween}>
                  <Text style={styles.title}>{task.title}</Text>
                  <Badge label={task.priority} bg={pCol.bg} color={pCol.text} />
                </View>
                {task.description ? <Text style={styles.desc}>{task.description}</Text> : null}
                <View style={styles.metaRow}>
                  <Badge label={task.category} />
                  <Badge label={`${task.estimated_minutes}m`} />
                  <Badge label={task.status.replace("_", " ")} bg={sCol.bg} color={sCol.text} />
                  {task.recurrence_rule ? (
                    <Badge
                      label={`Repeats ${task.recurrence_rule.frequency}`}
                      bg={Colors.primaryLight}
                      color={Colors.primaryDark}
                    />
                  ) : null}
                  {task.is_fixed ? <Badge label="Fixed" bg="#E2E8F0" color="#334155" /> : null}
                </View>

                <View style={styles.cardActions}>
                  <Button
                    title="Edit"
                    variant="secondary"
                    onPress={() => {
                      setEditingTask(task);
                      setModalOpen(true);
                    }}
                    style={{ flex: 1 }}
                  />
                  <Button
                    title="Archive"
                    variant="ghost"
                    onPress={() => handleDeleteTask(task)}
                    style={{ flex: 1 }}
                  />
                </View>
              </Card>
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
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  topRow: { flexDirection: "row", gap: 8, marginBottom: 12 },
  searchInput: {
    flex: 1,
    backgroundColor: Colors.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingHorizontal: 12,
    fontSize: 15,
    color: Colors.text,
  },
  filterRow: { flexDirection: "row", gap: 8 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  chipActive: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  chipText: { fontSize: 12, fontWeight: "700", color: Colors.textSecondary },
  chipTextActive: { color: "#FFFFFF" },
  rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  title: { fontSize: 16, fontWeight: "700", color: Colors.text, flex: 1 },
  desc: { fontSize: 13, color: Colors.textSecondary, marginTop: 4 },
  metaRow: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 10 },
  cardActions: { flexDirection: "row", gap: 8, marginTop: 12 },
});
