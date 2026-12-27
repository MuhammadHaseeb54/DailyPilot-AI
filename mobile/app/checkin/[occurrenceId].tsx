import React, { useState } from "react";
import { ScrollView, StyleSheet, Switch, Text, TextInput, TouchableOpacity, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";

import { Button } from "../../src/components/Button";
import { Card } from "../../src/components/Card";
import { ProposalCard } from "../../src/components/ProposalCard";
import { ErrorBanner } from "../../src/components/StateViews";
import { daypilotApi } from "../../src/services/daypilotApi";
import { Colors } from "../../src/theme/colors";
import type { ScheduleProposal } from "../../src/types/api";

const OUTCOMES = [
  { key: "completed", label: "Completed" },
  { key: "partially_completed", label: "Partially Completed" },
  { key: "missed", label: "Missed" },
  { key: "skipped", label: "Skipped" },
] as const;

const REASONS = [
  { code: "unexpected_commitment", label: "Unexpected commitment" },
  { code: "underestimated_duration", label: "Took longer than expected" },
  { code: "low_energy_fatigue", label: "Low energy / fatigue" },
  { code: "distraction_procrastination", label: "Distraction / procrastination" },
  { code: "blocked_dependency", label: "Blocked by dependency" },
  { code: "schedule_conflict", label: "Schedule conflict" },
  { code: "other", label: "Other" },
];

export default function CheckInScreen() {
  const { occurrenceId } = useLocalSearchParams<{ occurrenceId: string }>();
  const [outcome, setOutcome] = useState<(typeof OUTCOMES)[number]["key"]>("completed");
  const [reasonCode, setReasonCode] = useState("unexpected_commitment");
  const [note, setNote] = useState("");
  const [requestReschedule, setRequestReschedule] = useState(true);
  const [proposal, setProposal] = useState<ScheduleProposal | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [proposalBusy, setProposalBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);

  const needsReason = outcome === "missed" || outcome === "partially_completed";

  const handleSubmit = async () => {
    if (!occurrenceId) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await daypilotApi.submitCheckIn(occurrenceId, {
        outcome,
        reason_code: needsReason ? reasonCode : undefined,
        note: note.trim() || undefined,
        completion_percent: outcome === "completed" ? 100 : outcome === "partially_completed" ? 50 : 0,
        request_reschedule: needsReason ? requestReschedule : false,
      });
      setSubmitted(true);
      if (res.reschedule_proposal) {
        setProposal(res.reschedule_proposal);
      } else {
        router.back();
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to submit check-in.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleApprove = async (proposalId: string) => {
    setProposalBusy(true);
    try {
      await daypilotApi.approveProposal(proposalId);
      router.replace("/(tabs)/schedule");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not apply reschedule proposal.");
    } finally {
      setProposalBusy(false);
    }
  };

  const handleReject = async (proposalId: string) => {
    setProposalBusy(true);
    try {
      await daypilotApi.rejectProposal(proposalId);
      router.back();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not reject proposal.");
    } finally {
      setProposalBusy(false);
    }
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
      {error ? <ErrorBanner message={error} /> : null}

      <Card>
        <Text style={styles.title}>How did this scheduled task go?</Text>
        <Text style={styles.subtitle}>
          Honest check-ins power accurate productivity analytics and adaptive recovery plans.
        </Text>

        <View style={styles.optionGrid}>
          {OUTCOMES.map((opt) => (
            <TouchableOpacity
              key={opt.key}
              onPress={() => setOutcome(opt.key)}
              style={[styles.optionCard, outcome === opt.key && styles.optionCardActive]}
            >
              <Text style={[styles.optionText, outcome === opt.key && styles.optionTextActive]}>
                {opt.label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        {needsReason ? (
          <>
            <Text style={styles.label}>Why was this task not fully completed?</Text>
            <View style={styles.chipWrap}>
              {REASONS.map((r) => (
                <TouchableOpacity
                  key={r.code}
                  onPress={() => setReasonCode(r.code)}
                  style={[styles.chip, reasonCode === r.code && styles.chipActive]}
                >
                  <Text style={[styles.chipText, reasonCode === r.code && styles.chipTextActive]}>
                    {r.label}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <View style={styles.switchRow}>
              <Text style={styles.switchLabel}>Generate validated reschedule proposal</Text>
              <Switch value={requestReschedule} onValueChange={setRequestReschedule} />
            </View>
          </>
        ) : null}

        <Text style={styles.label}>Optional Reflection Note</Text>
        <TextInput
          value={note}
          onChangeText={setNote}
          placeholder="Add any context for future planning..."
          multiline
          style={styles.input}
        />

        <Button
          title={submitted ? "Check-in Recorded" : "Submit Check-in"}
          onPress={handleSubmit}
          loading={submitting}
          disabled={submitted}
          style={{ marginTop: 16 }}
        />
      </Card>

      {proposal ? (
        <ProposalCard
          proposal={proposal}
          busy={proposalBusy}
          onApprove={handleApprove}
          onReject={handleReject}
        />
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  title: { fontSize: 18, fontWeight: "800", color: Colors.text },
  subtitle: { fontSize: 13, color: Colors.textSecondary, marginTop: 4, marginBottom: 14 },
  optionGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  optionCard: {
    width: "48%",
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.surfaceSubtle,
    alignItems: "center",
  },
  optionCardActive: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  optionText: { fontSize: 13, fontWeight: "700", color: Colors.text },
  optionTextActive: { color: "#FFFFFF" },
  label: { fontSize: 13, fontWeight: "700", color: Colors.textSecondary, marginTop: 14, marginBottom: 6 },
  chipWrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: Colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  chipActive: { backgroundColor: Colors.primaryLight, borderColor: Colors.primary },
  chipText: { fontSize: 12, color: Colors.textSecondary, fontWeight: "600" },
  chipTextActive: { color: Colors.primaryDark, fontWeight: "700" },
  switchRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 14 },
  switchLabel: { flex: 1, fontSize: 14, color: Colors.text },
  input: {
    backgroundColor: Colors.surfaceSubtle,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 12,
    minHeight: 72,
    textAlignVertical: "top",
    fontSize: 14,
    color: Colors.text,
  },
});
