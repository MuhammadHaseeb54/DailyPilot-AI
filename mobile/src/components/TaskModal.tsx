import React, { useEffect, useState } from "react";
import {
  Modal,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";

import { Colors } from "../theme/colors";
import type { TaskItem, TaskPriority } from "../types/api";
import { Button } from "./Button";

const PRIORITIES: TaskPriority[] = ["low", "medium", "high", "urgent"];
const CATEGORIES = ["Study", "Work", "Personal", "Health", "University", "General"];

export interface TaskFormValues {
  title: string;
  description: string;
  category: string;
  priority: TaskPriority;
  estimated_minutes: number;
  is_fixed: boolean;
  recurring: boolean;
  frequency: "daily" | "weekly";
  schedule_now: boolean;
  start_hour: string;
  create_default_reminder: boolean;
}

export function TaskModal({
  visible,
  initialTask,
  onClose,
  onSubmit,
}: {
  visible: boolean;
  initialTask?: TaskItem | null;
  onClose: () => void;
  onSubmit: (values: TaskFormValues) => Promise<void>;
}) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState("General");
  const [priority, setPriority] = useState<TaskPriority>("medium");
  const [estimated, setEstimated] = useState("45");
  const [isFixed, setIsFixed] = useState(false);
  const [recurring, setRecurring] = useState(false);
  const [frequency, setFrequency] = useState<"daily" | "weekly">("daily");
  const [scheduleNow, setScheduleNow] = useState(false);
  const [startHour, setStartHour] = useState("10:00");
  const [createReminder, setCreateReminder] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (initialTask) {
      setTitle(initialTask.title);
      setDescription(initialTask.description ?? "");
      setCategory(initialTask.category);
      setPriority(initialTask.priority);
      setEstimated(String(initialTask.estimated_minutes));
      setIsFixed(initialTask.is_fixed);
      setRecurring(Boolean(initialTask.recurrence_rule));
      setScheduleNow(Boolean(initialTask.scheduled_start));
    } else {
      setTitle("");
      setDescription("");
      setCategory("General");
      setPriority("medium");
      setEstimated("45");
      setIsFixed(false);
      setRecurring(false);
      setScheduleNow(false);
      setStartHour("10:00");
      setCreateReminder(true);
    }
    setError(null);
  }, [initialTask, visible]);

  const handleSave = async () => {
    const trimmed = title.trim();
    const mins = parseInt(estimated, 10);
    if (!trimmed) {
      setError("Task title is required.");
      return;
    }
    if (Number.isNaN(mins) || mins < 5 || mins > 720) {
      setError("Estimated duration must be between 5 and 720 minutes.");
      return;
    }
    setError(null);
    setSaving(true);
    try {
      await onSubmit({
        title: trimmed,
        description: description.trim(),
        category,
        priority,
        estimated_minutes: mins,
        is_fixed: isFixed,
        recurring,
        frequency,
        schedule_now: scheduleNow,
        start_hour: startHour,
        create_default_reminder: createReminder,
      });
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to save task.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet">
      <ScrollView style={styles.container} contentContainerStyle={{ paddingBottom: 40 }}>
        <View style={styles.header}>
          <Text style={styles.heading}>{initialTask ? "Edit Task" : "New Task"}</Text>
          <TouchableOpacity onPress={onClose}>
            <Text style={styles.closeText}>Cancel</Text>
          </TouchableOpacity>
        </View>

        {error ? <Text style={styles.error}>{error}</Text> : null}

        <Text style={styles.label}>Title *</Text>
        <TextInput
          value={title}
          onChangeText={setTitle}
          placeholder="e.g., Study Machine Learning"
          style={styles.input}
        />

        <Text style={styles.label}>Description</Text>
        <TextInput
          value={description}
          onChangeText={setDescription}
          placeholder="Optional details or notes"
          multiline
          style={[styles.input, { minHeight: 72, textAlignVertical: "top" }]}
        />

        <Text style={styles.label}>Priority</Text>
        <View style={styles.chipRow}>
          {PRIORITIES.map((p) => (
            <TouchableOpacity
              key={p}
              onPress={() => setPriority(p)}
              style={[styles.chip, priority === p && styles.chipActive]}
            >
              <Text style={[styles.chipText, priority === p && styles.chipTextActive]}>
                {p.toUpperCase()}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        <Text style={styles.label}>Category</Text>
        <View style={styles.chipRow}>
          {CATEGORIES.map((c) => (
            <TouchableOpacity
              key={c}
              onPress={() => setCategory(c)}
              style={[styles.chip, category === c && styles.chipActive]}
            >
              <Text style={[styles.chipText, category === c && styles.chipTextActive]}>{c}</Text>
            </TouchableOpacity>
          ))}
        </View>

        <Text style={styles.label}>Estimated Duration (minutes)</Text>
        <TextInput
          value={estimated}
          onChangeText={setEstimated}
          keyboardType="number-pad"
          style={styles.input}
        />

        <View style={styles.switchRow}>
          <Text style={styles.switchLabel}>Fixed Commitment (cannot be moved by AI)</Text>
          <Switch value={isFixed} onValueChange={setIsFixed} />
        </View>

        {!initialTask ? (
          <>
            <View style={styles.switchRow}>
              <Text style={styles.switchLabel}>Schedule for today at specific time</Text>
              <Switch value={scheduleNow} onValueChange={setScheduleNow} />
            </View>

            {scheduleNow ? (
              <>
                <Text style={styles.label}>Start Time (HH:MM 24h)</Text>
                <TextInput
                  value={startHour}
                  onChangeText={setStartHour}
                  placeholder="10:00"
                  style={styles.input}
                />
                <View style={styles.switchRow}>
                  <Text style={styles.switchLabel}>Attach Default Reminder</Text>
                  <Switch value={createReminder} onValueChange={setCreateReminder} />
                </View>
              </>
            ) : null}

            <View style={styles.switchRow}>
              <Text style={styles.switchLabel}>Recurring Task</Text>
              <Switch value={recurring} onValueChange={setRecurring} />
            </View>

            {recurring ? (
              <View style={styles.chipRow}>
                {(["daily", "weekly"] as const).map((f) => (
                  <TouchableOpacity
                    key={f}
                    onPress={() => setFrequency(f)}
                    style={[styles.chip, frequency === f && styles.chipActive]}
                  >
                    <Text style={[styles.chipText, frequency === f && styles.chipTextActive]}>
                      {f.toUpperCase()}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            ) : null}
          </>
        ) : null}

        <Button
          title={initialTask ? "Save Changes" : "Create Task"}
          onPress={handleSave}
          loading={saving}
          style={{ marginTop: 16 }}
        />
      </ScrollView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
    padding: 20,
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 16,
    marginTop: 8,
  },
  heading: {
    fontSize: 22,
    fontWeight: "800",
    color: Colors.text,
  },
  closeText: {
    fontSize: 15,
    color: Colors.primary,
    fontWeight: "600",
  },
  error: {
    backgroundColor: Colors.dangerBg,
    color: Colors.danger,
    padding: 10,
    borderRadius: 10,
    marginBottom: 12,
    fontSize: 13,
  },
  label: {
    fontSize: 13,
    fontWeight: "700",
    color: Colors.textSecondary,
    marginTop: 12,
    marginBottom: 6,
  },
  input: {
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 12,
    padding: 12,
    fontSize: 15,
    color: Colors.text,
  },
  chipRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.surface,
  },
  chipActive: {
    backgroundColor: Colors.primary,
    borderColor: Colors.primary,
  },
  chipText: {
    fontSize: 12,
    fontWeight: "700",
    color: Colors.textSecondary,
  },
  chipTextActive: {
    color: "#FFFFFF",
  },
  switchRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: 14,
  },
  switchLabel: {
    flex: 1,
    fontSize: 14,
    color: Colors.text,
    marginRight: 10,
  },
});
