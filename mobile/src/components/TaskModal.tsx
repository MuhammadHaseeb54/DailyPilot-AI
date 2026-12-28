import React, { useEffect, useState } from "react";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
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

import { useAuth } from "../context/AuthContext";
import { useTheme } from "../context/ThemeContext";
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
  reminder_channel: "push" | "email" | "both";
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
  const { user } = useAuth();
  const { colors, gradients, priorityColors, categoryColors, shadows } = useTheme();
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
  const [reminderChannel, setReminderChannel] = useState<"push" | "email" | "both">("both");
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
        reminder_channel: reminderChannel,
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
      <LinearGradient colors={gradients.pageBg} style={{ flex: 1 }}>
        <ScrollView style={styles.container} contentContainerStyle={{ paddingBottom: 48 }}>
          <View style={styles.header}>
            <TouchableOpacity
              onPress={onClose}
              style={[styles.backBtn, { backgroundColor: colors.surface }]}
            >
              <Ionicons name="chevron-back" size={20} color={colors.text} />
            </TouchableOpacity>
            <Text style={[styles.heading, { color: colors.text }]}>
              {initialTask ? "Edit Task" : "Create Task"}
            </Text>
            <View style={{ width: 38 }} />
          </View>

          <View style={styles.iconHeroWrap}>
            <LinearGradient colors={gradients.coralCta} style={[styles.iconTile, shadows.card]}>
              <Ionicons name="sparkles" size={32} color="#FFFFFF" />
            </LinearGradient>
          </View>

          {error ? (
            <Text style={[styles.error, { backgroundColor: colors.dangerBg, color: colors.danger }]}>
              {error}
            </Text>
          ) : null}

          <View
            style={[
              styles.bigInputCard,
              { backgroundColor: colors.surface, borderColor: colors.border },
              shadows.card,
            ]}
          >
            <TextInput
              value={title}
              onChangeText={setTitle}
              placeholder="Enter new task title..."
              placeholderTextColor={colors.textMuted}
              style={[styles.titleInput, { color: colors.text }]}
            />
            <TextInput
              value={description}
              onChangeText={setDescription}
              placeholder="Add notes, links, or study chapters (optional)"
              placeholderTextColor={colors.textMuted}
              multiline
              style={[styles.descInput, { color: colors.textSecondary }]}
            />
          </View>

          <View
            style={[
              styles.sectionCard,
              { backgroundColor: colors.surface, borderColor: colors.border },
              shadows.card,
            ]}
          >
            <Text style={[styles.label, { color: colors.textSecondary }]}>Priority</Text>
            <View style={styles.chipRow}>
              {PRIORITIES.map((p) => {
                const active = priority === p;
                const pCol = priorityColors[p];
                return (
                  <TouchableOpacity
                    key={p}
                    onPress={() => setPriority(p)}
                    style={[
                      styles.chip,
                      active
                        ? { backgroundColor: pCol.strip, borderColor: pCol.strip }
                        : { backgroundColor: pCol.bg, borderColor: "transparent" },
                    ]}
                  >
                    <Text style={[styles.chipText, { color: active ? "#FFFFFF" : pCol.text }]}>
                      {p.toUpperCase()}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <Text style={[styles.label, { color: colors.textSecondary }]}>Category</Text>
            <View style={styles.chipRow}>
              {CATEGORIES.map((c) => {
                const active = category === c;
                const catCol = categoryColors[c] ?? { bg: colors.surfaceSubtle, text: colors.textSecondary };
                return (
                  <TouchableOpacity
                    key={c}
                    onPress={() => setCategory(c)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: active ? colors.primary : catCol.bg,
                        borderColor: active ? colors.primary : "transparent",
                      },
                    ]}
                  >
                    <Text style={[styles.chipText, { color: active ? "#FFFFFF" : catCol.text }]}>
                      {c}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <Text style={[styles.label, { color: colors.textSecondary }]}>
              Estimated Duration (minutes)
            </Text>
            <View style={styles.durationRow}>
              {["15", "30", "45", "60", "90", "120"].map((m) => (
                <TouchableOpacity
                  key={m}
                  onPress={() => setEstimated(m)}
                  style={[
                    styles.miniPill,
                    { backgroundColor: estimated === m ? colors.primary : colors.surfaceSubtle },
                  ]}
                >
                  <Text
                    style={[
                      styles.chipText,
                      { color: estimated === m ? "#FFFFFF" : colors.textSecondary },
                    ]}
                  >
                    {m}m
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
            <TextInput
              value={estimated}
              onChangeText={setEstimated}
              keyboardType="number-pad"
              style={[styles.input, { backgroundColor: colors.surfaceSubtle, color: colors.text }]}
            />
          </View>

          <View
            style={[
              styles.sectionCard,
              { backgroundColor: colors.surface, borderColor: colors.border },
              shadows.card,
            ]}
          >
            <View style={styles.switchRow}>
              <Text style={[styles.switchLabel, { color: colors.text }]}>
                Fixed Commitment (locked for AI)
              </Text>
              <Switch
                value={isFixed}
                onValueChange={setIsFixed}
                trackColor={{ true: colors.primary, false: colors.borderStrong }}
              />
            </View>

            {!initialTask ? (
              <>
                <View style={styles.switchRow}>
                  <Text style={[styles.switchLabel, { color: colors.text }]}>
                    Schedule today at specific time
                  </Text>
                  <Switch
                    value={scheduleNow}
                    onValueChange={setScheduleNow}
                    trackColor={{ true: colors.primary, false: colors.borderStrong }}
                  />
                </View>

                {scheduleNow ? (
                  <>
                    <Text style={[styles.label, { color: colors.textSecondary }]}>
                      Start Time (HH:MM 24h)
                    </Text>
                    <TextInput
                      value={startHour}
                      onChangeText={setStartHour}
                      placeholder="10:00"
                      placeholderTextColor={colors.textMuted}
                      style={[
                        styles.input,
                        { backgroundColor: colors.surfaceSubtle, color: colors.text },
                      ]}
                    />
                    <View style={styles.switchRow}>
                      <Text style={[styles.switchLabel, { color: colors.text }]}>
                        Attach Reminder (Email / Push)
                      </Text>
                      <Switch
                        value={createReminder}
                        onValueChange={setCreateReminder}
                        trackColor={{ true: colors.primary, false: colors.borderStrong }}
                      />
                    </View>
                    {createReminder ? (
                      <View style={{ marginTop: 6 }}>
                        <View style={styles.chipRow}>
                          {(["both", "email", "push"] as const).map((ch) => (
                            <TouchableOpacity
                              key={ch}
                              onPress={() => setReminderChannel(ch)}
                              style={[
                                styles.chip,
                                {
                                  backgroundColor:
                                    reminderChannel === ch ? colors.primary : colors.surfaceSubtle,
                                  borderColor:
                                    reminderChannel === ch ? colors.primary : colors.border,
                                },
                              ]}
                            >
                              <Text
                                style={[
                                  styles.chipText,
                                  {
                                    color:
                                      reminderChannel === ch ? "#FFFFFF" : colors.textSecondary,
                                  },
                                ]}
                              >
                                {ch === "both" ? "EMAIL + PUSH" : ch.toUpperCase()}
                              </Text>
                            </TouchableOpacity>
                          ))}
                        </View>
                        {reminderChannel !== "push" && user?.email ? (
                          <Text
                            style={{
                              fontSize: 12,
                              color: colors.textSecondary,
                              marginTop: 6,
                              fontWeight: "600",
                            }}
                          >
                            📧 Sends to login email: {user.email}
                          </Text>
                        ) : null}
                      </View>
                    ) : null}
                  </>
                ) : null}

                <View style={styles.switchRow}>
                  <Text style={[styles.switchLabel, { color: colors.text }]}>Repeat Task</Text>
                  <Switch
                    value={recurring}
                    onValueChange={setRecurring}
                    trackColor={{ true: colors.primary, false: colors.borderStrong }}
                  />
                </View>

                {recurring ? (
                  <View style={[styles.chipRow, { marginTop: 10 }]}>
                    {(["daily", "weekly"] as const).map((f) => (
                      <TouchableOpacity
                        key={f}
                        onPress={() => setFrequency(f)}
                        style={[
                          styles.chip,
                          {
                            backgroundColor: frequency === f ? colors.primary : colors.surfaceSubtle,
                            borderColor: frequency === f ? colors.primary : colors.border,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.chipText,
                            { color: frequency === f ? "#FFFFFF" : colors.textSecondary },
                          ]}
                        >
                          {f.toUpperCase()}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                ) : null}
              </>
            ) : null}
          </View>

          <Button
            title={initialTask ? "Save Changes" : "Create Task"}
            variant="coral"
            onPress={handleSave}
            loading={saving}
            style={{ marginTop: 6 }}
          />
        </ScrollView>
      </LinearGradient>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 20 },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 14,
    marginTop: 6,
  },
  backBtn: { width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center" },
  heading: { fontSize: 19, fontWeight: "800" },
  iconHeroWrap: { alignItems: "center", marginBottom: 16 },
  iconTile: { width: 68, height: 68, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  error: { padding: 12, borderRadius: 16, marginBottom: 12, fontSize: 13, fontWeight: "700" },
  bigInputCard: { borderRadius: 24, padding: 16, marginBottom: 14, borderWidth: 1 },
  titleInput: { fontSize: 18, fontWeight: "800", paddingVertical: 6 },
  descInput: { fontSize: 14, minHeight: 54, textAlignVertical: "top", marginTop: 6 },
  sectionCard: { borderRadius: 24, padding: 16, marginBottom: 14, borderWidth: 1 },
  label: {
    fontSize: 12,
    fontWeight: "800",
    textTransform: "uppercase",
    letterSpacing: 0.5,
    marginTop: 10,
    marginBottom: 8,
  },
  input: { borderRadius: 14, padding: 12, fontSize: 15, marginTop: 6 },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  durationRow: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginBottom: 4 },
  miniPill: { paddingHorizontal: 11, paddingVertical: 6, borderRadius: 999 },
  chip: { paddingHorizontal: 13, paddingVertical: 8, borderRadius: 999, borderWidth: 1 },
  chipText: { fontSize: 12, fontWeight: "800" },
  switchRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 8,
  },
  switchLabel: { flex: 1, fontSize: 14, fontWeight: "600", marginRight: 10 },
});
