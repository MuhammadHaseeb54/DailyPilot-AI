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
import { Card } from "../../src/components/Card";
import { ProposalCard } from "../../src/components/ProposalCard";
import { EmptyView, ErrorBanner, LoadingView } from "../../src/components/StateViews";
import { WeekDayStrip } from "../../src/components/WeekDayStrip";
import { useTheme } from "../../src/context/ThemeContext";
import { daypilotApi } from "../../src/services/daypilotApi";
import type { DaySchedule, ScheduleProposal } from "../../src/types/api";

function formatClock(iso: string): string {
  return new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export default function ScheduleScreen() {
  const { colors, gradients, priorityColors, statusColors, categoryColors, shadows } = useTheme();
  const [dateOffset, setDateOffset] = useState(0);
  const [schedule, setSchedule] = useState<DaySchedule | null>(null);
  const [proposals, setProposals] = useState<ScheduleProposal[]>([]);
  const [loading, setLoading] = useState(true);
  const [planning, setPlanning] = useState(false);
  const [proposalBusy, setProposalBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedDateStr = (() => {
    const d = new Date();
    d.setDate(d.getDate() + dateOffset);
    return d.toISOString().slice(0, 10);
  })();

  const loadSchedule = useCallback(async () => {
    try {
      setError(null);
      const [dayData, pendingProps] = await Promise.all([
        daypilotApi.getDaySchedule(selectedDateStr),
        daypilotApi.listProposals("pending"),
      ]);
      setSchedule(dayData);
      setProposals(pendingProps);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load daily schedule.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [selectedDateStr]);

  useEffect(() => {
    loadSchedule();
  }, [loadSchedule]);

  const handleGeneratePlan = async () => {
    setPlanning(true);
    setError(null);
    try {
      await daypilotApi.planSchedule({ target_date: selectedDateStr });
      await loadSchedule();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to generate schedule plan.");
    } finally {
      setPlanning(false);
    }
  };

  const handleApprove = async (proposalId: string) => {
    setProposalBusy(true);
    setError(null);
    try {
      await daypilotApi.approveProposal(proposalId);
      await loadSchedule();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to approve proposal.");
    } finally {
      setProposalBusy(false);
    }
  };

  const handleReject = async (proposalId: string) => {
    setProposalBusy(true);
    setError(null);
    try {
      await daypilotApi.rejectProposal(proposalId);
      await loadSchedule();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to reject proposal.");
    } finally {
      setProposalBusy(false);
    }
  };

  const handleReschedule = async (occurrenceId: string) => {
    setProposalBusy(true);
    setError(null);
    try {
      await daypilotApi.rescheduleOccurrence(occurrenceId, {
        preferred_date: selectedDateStr,
        create_proposal: true,
      });
      await loadSchedule();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not calculate alternative slots.");
    } finally {
      setProposalBusy(false);
    }
  };

  if (loading) return <LoadingView message="Building your daily timeline..." />;

  const scheduledMinutes =
    schedule?.items.reduce((acc, i) => {
      return (
        acc +
        Math.max(
          0,
          Math.round((new Date(i.end_time).getTime() - new Date(i.start_time).getTime()) / 60000)
        )
      );
    }, 0) ?? 0;
  const freeMinutes = schedule?.free_slots.reduce((acc, s) => acc + s.duration_minutes, 0) ?? 0;
  const completedCount =
    schedule?.items.filter((i) => i.occurrence_status === "completed").length ?? 0;
  const rate =
    schedule && schedule.items.length > 0
      ? Math.round((completedCount / schedule.items.length) * 100)
      : 0;

  return (
    <LinearGradient colors={gradients.pageBg} style={{ flex: 1 }}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              loadSchedule();
            }}
          />
        }
      >
        <Text style={[styles.pageTitle, { color: colors.text }]}>Track Your Schedule</Text>
        <View style={styles.subInfoRow}>
          <Ionicons name="calendar" size={15} color={colors.primary} />
          <Text style={[styles.subInfoText, { color: colors.textSecondary }]}>
            {selectedDateStr} • Workday {schedule?.workday_start ?? "09:00"} –{" "}
            {schedule?.workday_end ?? "18:00"}
          </Text>
        </View>

        <WeekDayStrip selectedOffset={dateOffset} onSelectOffset={setDateOffset} />

        {/* Colorful 3-Up Bento Stats */}
        <View style={styles.statsRow}>
          <View
            style={[
              styles.statBox,
              { backgroundColor: colors.bentoSkyBg, borderColor: colors.border },
              shadows.card,
            ]}
          >
            <Text style={[styles.statValue, { color: colors.text }]}>
              {Math.floor(scheduledMinutes / 60)}h {scheduledMinutes % 60}m
            </Text>
            <Text style={[styles.statLabel, { color: colors.textSecondary }]}>Planned</Text>
          </View>
          <View
            style={[
              styles.statBox,
              { backgroundColor: colors.bentoMintBg, borderColor: colors.border },
              shadows.card,
            ]}
          >
            <Text style={[styles.statValue, { color: colors.text }]}>
              {Math.floor(freeMinutes / 60)}h {freeMinutes % 60}m
            </Text>
            <Text style={[styles.statLabel, { color: colors.textSecondary }]}>Free Time</Text>
          </View>
          <View
            style={[
              styles.statBox,
              { backgroundColor: colors.bentoPinkBg, borderColor: colors.border },
              shadows.card,
            ]}
          >
            <Text style={[styles.statValue, { color: colors.primary }]}>{rate}%</Text>
            <Text style={[styles.statLabel, { color: colors.textSecondary }]}>Done Rate</Text>
          </View>
        </View>

        <Button
          title="✨ Generate Smart Schedule Proposal"
          variant="primary"
          onPress={handleGeneratePlan}
          loading={planning}
          style={{ marginBottom: 16 }}
        />

        {error ? <ErrorBanner message={error} onRetry={loadSchedule} /> : null}

        {schedule && schedule.conflicts.length > 0 ? (
          <Card style={{ backgroundColor: colors.dangerBg, borderColor: colors.coral }}>
            <Text style={[styles.conflictTitle, { color: colors.danger }]}>
              ⚠️ Schedule Conflicts Detected
            </Text>
            {schedule.conflicts.map((c, idx) => (
              <Text key={idx} style={[styles.conflictText, { color: colors.danger }]}>
                • {c.message}
              </Text>
            ))}
          </Card>
        ) : null}

        {proposals.length > 0 ? (
          <>
            <Text style={[styles.sectionTitle, { color: colors.text }]}>Pending Proposals</Text>
            {proposals.map((p) => (
              <ProposalCard
                key={p.id}
                proposal={p}
                busy={proposalBusy}
                onApprove={handleApprove}
                onReject={handleReject}
              />
            ))}
          </>
        ) : null}

        <Text style={[styles.sectionTitle, { color: colors.text }]}>Daily Timeline</Text>
        {schedule && schedule.items.length > 0 ? (
          schedule.items.map((item) => {
            const pCol = priorityColors[item.priority] ?? priorityColors.medium;
            const sCol = statusColors[item.occurrence_status] ?? statusColors.planned;
            const catCol = categoryColors[item.category] ?? {
              bg: colors.surfaceSubtle,
              text: colors.textSecondary,
            };
            return (
              <View
                key={item.schedule_item_id}
                style={[
                  styles.timelineCard,
                  { backgroundColor: pCol.cardBg, borderColor: colors.border },
                  shadows.card,
                ]}
              >
                <View style={[styles.leftBar, { backgroundColor: pCol.strip }]} />
                <View style={{ flex: 1 }}>
                  <View style={styles.rowBetween}>
                    <Text style={[styles.itemTime, { color: colors.primaryDark }]}>
                      {formatClock(item.start_time)} – {formatClock(item.end_time)}
                    </Text>
                    <Badge
                      label={item.occurrence_status.replace("_", " ")}
                      bg={sCol.bg}
                      color={sCol.text}
                    />
                  </View>
                  <Text style={[styles.itemTitle, { color: colors.text }]}>{item.task_title}</Text>
                  <View style={styles.badgeRow}>
                    <Badge label={item.priority} bg={pCol.bg} color={pCol.text} />
                    <Badge label={item.category} bg={catCol.bg} color={catCol.text} />
                    {item.is_locked ? <Badge label="Fixed" /> : null}
                  </View>
                  <View style={styles.actionRow}>
                    <Button
                      title="Check-in"
                      variant="mint"
                      onPress={() => router.push(`/checkin/${item.occurrence_id}`)}
                      style={{ flex: 1 }}
                    />
                    {!item.is_locked ? (
                      <Button
                        title="Alt Slot"
                        variant="amber"
                        onPress={() => handleReschedule(item.occurrence_id)}
                        disabled={proposalBusy}
                        style={{ flex: 1 }}
                      />
                    ) : null}
                  </View>
                </View>
              </View>
            );
          })
        ) : (
          <EmptyView
            title="No tasks scheduled for this day"
            subtitle="Tap 'Generate Smart Schedule Proposal' to let the deterministic engine place your pending tasks."
          />
        )}

        {schedule && schedule.free_slots.length > 0 ? (
          <>
            <Text style={[styles.sectionTitle, { color: colors.text }]}>Open Free Slots</Text>
            <View style={styles.freeGrid}>
              {schedule.free_slots.map((slot, idx) => (
                <TouchableOpacity
                  key={idx}
                  onPress={handleGeneratePlan}
                  style={[
                    styles.freeSlotPill,
                    { backgroundColor: colors.surface, borderColor: colors.border },
                    shadows.card,
                  ]}
                >
                  <Ionicons name="sparkles" size={15} color={colors.mint} />
                  <Text style={[styles.freeSlotText, { color: colors.textSecondary }]}>
                    {formatClock(slot.start_time)} – {formatClock(slot.end_time)} (
                    {slot.duration_minutes}m)
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          </>
        ) : null}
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
  pageTitle: { fontSize: 26, fontWeight: "900" },
  subInfoRow: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 4, marginBottom: 14 },
  subInfoText: { fontSize: 13, fontWeight: "600" },
  statsRow: { flexDirection: "row", gap: 10, marginBottom: 14 },
  statBox: {
    flex: 1,
    borderRadius: 20,
    paddingVertical: 14,
    paddingHorizontal: 10,
    alignItems: "center",
    borderWidth: 1,
  },
  statValue: { fontSize: 16, fontWeight: "900" },
  statLabel: { fontSize: 11, fontWeight: "800", marginTop: 3 },
  sectionTitle: { fontSize: 17, fontWeight: "900", marginBottom: 10, marginTop: 6 },
  conflictTitle: { fontSize: 14, fontWeight: "800", marginBottom: 4 },
  conflictText: { fontSize: 13 },
  timelineCard: {
    flexDirection: "row",
    borderRadius: 24,
    padding: 15,
    marginBottom: 12,
    gap: 12,
    borderWidth: 1,
  },
  leftBar: { width: 5, borderRadius: 4 },
  rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  itemTime: { fontSize: 13, fontWeight: "800" },
  itemTitle: { fontSize: 16, fontWeight: "800", marginTop: 4 },
  badgeRow: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 8 },
  actionRow: { flexDirection: "row", gap: 8, marginTop: 12 },
  freeGrid: { gap: 8 },
  freeSlotPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderRadius: 18,
    padding: 13,
    borderWidth: 1,
  },
  freeSlotText: { fontSize: 13, fontWeight: "700" },
});
