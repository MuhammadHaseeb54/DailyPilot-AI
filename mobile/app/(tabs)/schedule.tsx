import React, { useCallback, useEffect, useState } from "react";
import { RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";

import { Badge } from "../../src/components/Badge";
import { Button } from "../../src/components/Button";
import { Card } from "../../src/components/Card";
import { ProposalCard } from "../../src/components/ProposalCard";
import { EmptyView, ErrorBanner, LoadingView } from "../../src/components/StateViews";
import { daypilotApi } from "../../src/services/daypilotApi";
import { Colors, PriorityColors, StatusColors } from "../../src/theme/colors";
import type { DaySchedule, ScheduleProposal } from "../../src/types/api";

function formatClock(iso: string): string {
  return new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export default function ScheduleScreen() {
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

  if (loading) return <LoadingView message="Loading daily timeline..." />;

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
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
      <View style={styles.dateBar}>
        <Button title="← Prev" variant="ghost" onPress={() => setDateOffset((d) => d - 1)} />
        <View style={{ alignItems: "center" }}>
          <Text style={styles.dateTitle}>{selectedDateStr}</Text>
          <Text style={styles.dateSub}>
            Workday {schedule?.workday_start ?? "09:00"} – {schedule?.workday_end ?? "18:00"}
          </Text>
        </View>
        <Button title="Next →" variant="ghost" onPress={() => setDateOffset((d) => d + 1)} />
      </View>

      <Button
        title="Generate Smart Schedule Proposal"
        onPress={handleGeneratePlan}
        loading={planning}
        style={{ marginBottom: 14 }}
      />

      {error ? <ErrorBanner message={error} onRetry={loadSchedule} /> : null}

      {schedule && schedule.conflicts.length > 0 ? (
        <Card style={styles.conflictCard}>
          <Text style={styles.conflictTitle}>Schedule Conflicts Detected</Text>
          {schedule.conflicts.map((c, idx) => (
            <Text key={idx} style={styles.conflictText}>
              • {c.message}
            </Text>
          ))}
        </Card>
      ) : null}

      {proposals.length > 0 ? (
        <>
          <Text style={styles.sectionTitle}>Pending Proposals (Approval Required)</Text>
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

      <Text style={styles.sectionTitle}>Scheduled Timeline</Text>
      {schedule && schedule.items.length > 0 ? (
        schedule.items.map((item) => {
          const pCol = PriorityColors[item.priority] ?? PriorityColors.medium;
          const sCol = StatusColors[item.occurrence_status] ?? StatusColors.planned;
          return (
            <Card key={item.schedule_item_id}>
              <View style={styles.rowBetween}>
                <Text style={styles.itemTime}>
                  {formatClock(item.start_time)} – {formatClock(item.end_time)}
                </Text>
                <Badge label={item.occurrence_status.replace("_", " ")} bg={sCol.bg} color={sCol.text} />
              </View>
              <Text style={styles.itemTitle}>{item.task_title}</Text>
              <View style={styles.badgeRow}>
                <Badge label={item.priority} bg={pCol.bg} color={pCol.text} />
                <Badge label={item.category} />
                {item.is_locked ? <Badge label="Fixed" /> : null}
              </View>
              <View style={styles.actionRow}>
                <Button
                  title="Check-in"
                  variant="primary"
                  onPress={() => router.push(`/checkin/${item.occurrence_id}`)}
                  style={{ flex: 1 }}
                />
                {!item.is_locked ? (
                  <Button
                    title="Find Alt Slot"
                    variant="secondary"
                    onPress={() => handleReschedule(item.occurrence_id)}
                    disabled={proposalBusy}
                    style={{ flex: 1 }}
                  />
                ) : null}
              </View>
            </Card>
          );
        })
      ) : (
        <EmptyView
          title="No tasks scheduled for this day"
          subtitle="Tap 'Generate Smart Schedule Proposal' to place your pending tasks into available slots."
        />
      )}

      {schedule && schedule.free_slots.length > 0 ? (
        <>
          <Text style={styles.sectionTitle}>Available Free Slots</Text>
          {schedule.free_slots.map((slot, idx) => (
            <Card key={idx} style={styles.freeSlotCard}>
              <Text style={styles.freeSlotText}>
                {formatClock(slot.start_time)} – {formatClock(slot.end_time)} ({slot.duration_minutes}{" "}
                min open)
              </Text>
            </Card>
          ))}
        </>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  dateBar: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 12,
  },
  dateTitle: { fontSize: 16, fontWeight: "800", color: Colors.text },
  dateSub: { fontSize: 12, color: Colors.textMuted },
  sectionTitle: { fontSize: 16, fontWeight: "800", color: Colors.text, marginBottom: 8, marginTop: 6 },
  conflictCard: { backgroundColor: Colors.dangerBg, borderColor: "#FECACA" },
  conflictTitle: { fontSize: 14, fontWeight: "800", color: Colors.danger, marginBottom: 4 },
  conflictText: { fontSize: 13, color: Colors.danger },
  rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  itemTime: { fontSize: 13, fontWeight: "700", color: Colors.primary },
  itemTitle: { fontSize: 16, fontWeight: "700", color: Colors.text, marginTop: 4 },
  badgeRow: { flexDirection: "row", gap: 6, marginTop: 8 },
  actionRow: { flexDirection: "row", gap: 8, marginTop: 12 },
  freeSlotCard: { backgroundColor: Colors.surfaceSubtle, paddingVertical: 10 },
  freeSlotText: { fontSize: 13, color: Colors.textSecondary, fontWeight: "600" },
});
