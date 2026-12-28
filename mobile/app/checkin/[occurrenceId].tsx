import React, { useState } from "react";
import { LinearGradient } from "expo-linear-gradient";
import { ScrollView, StyleSheet, Switch, Text, TextInput, TouchableOpacity, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";

import { Button } from "../../src/components/Button";
import { Card } from "../../src/components/Card";
import { PilotMascot } from "../../src/components/PilotMascot";
import { ProposalCard } from "../../src/components/ProposalCard";
import { ErrorBanner } from "../../src/components/StateViews";
import { useTheme } from "../../src/context/ThemeContext";
import { daypilotApi } from "../../src/services/daypilotApi";
import type { ScheduleProposal } from "../../src/types/api";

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
  const { colors, gradients, shadows } = useTheme();
  const [outcome, setOutcome] = useState<"completed" | "partially_completed" | "missed" | "skipped">(
    "completed"
  );
  const [reasonCode, setReasonCode] = useState("unexpected_commitment");
  const [note, setNote] = useState("");
  const [requestReschedule, setRequestReschedule] = useState(true);
  const [proposal, setProposal] = useState<ScheduleProposal | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [proposalBusy, setProposalBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);

  const outcomes = [
    { key: "completed", label: "Completed", emoji: "🎉", bg: colors.bentoMintBg, text: colors.mintDark },
    {
      key: "partially_completed",
      label: "Partially Done",
      emoji: "🌤️",
      bg: colors.bentoAmberBg,
      text: colors.warning,
    },
    { key: "missed", label: "Missed", emoji: "🌧️", bg: colors.bentoCoralBg, text: colors.danger },
    { key: "skipped", label: "Skipped", emoji: "⏭️", bg: colors.surfaceSubtle, text: colors.textSecondary },
  ] as const;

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

  if (submitted && outcome === "completed") {
    return (
      <LinearGradient colors={gradients.warmCelebrate} style={styles.celebrateWrap}>
        <PilotMascot mood="celebrate" size={160} />
        <View style={[styles.xpBadge, { backgroundColor: colors.surface }, shadows.card]}>
          <Text style={[styles.xpText, { color: colors.amber }]}>⭐ +50 pts</Text>
        </View>
        <Text style={[styles.celebrateTitle, { color: colors.text }]}>
          Great job! You crushed{"\n"}today&apos;s task 🎉
        </Text>
        <Text style={[styles.celebrateSub, { color: colors.textSecondary }]}>
          Your completion history and weekly productivity score have been updated.
        </Text>
        <Button
          title="Done"
          variant="primary"
          onPress={() => router.replace("/(tabs)/home")}
          style={{ width: "100%", maxWidth: 320, marginTop: 24 }}
        />
      </LinearGradient>
    );
  }

  return (
    <LinearGradient colors={gradients.pageBg} style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={styles.scrollContent}>
        {error ? <ErrorBanner message={error} /> : null}

        <View style={styles.mascotHero}>
          <PilotMascot
            mood={outcome === "completed" ? "celebrate" : outcome === "missed" ? "encouraging" : "calm"}
            size={104}
          />
          <Text style={[styles.heroTitle, { color: colors.text }]}>How did this task go?</Text>
          <Text style={[styles.heroSub, { color: colors.textSecondary }]}>
            Honest check-ins help DayPilot adapt your schedule and boost consistency.
          </Text>
        </View>

        <Card>
          <View style={styles.optionGrid}>
            {outcomes.map((opt) => {
              const active = outcome === opt.key;
              return (
                <TouchableOpacity
                  key={opt.key}
                  onPress={() => setOutcome(opt.key)}
                  style={[
                    styles.optionCard,
                    { backgroundColor: active ? colors.primary : opt.bg },
                  ]}
                >
                  <Text style={styles.optionEmoji}>{opt.emoji}</Text>
                  <Text style={[styles.optionText, { color: active ? "#FFFFFF" : opt.text }]}>
                    {opt.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {needsReason ? (
            <>
              <Text style={[styles.label, { color: colors.textSecondary }]}>
                Why wasn&apos;t it fully completed?
              </Text>
              <View style={styles.chipWrap}>
                {REASONS.map((r) => (
                  <TouchableOpacity
                    key={r.code}
                    onPress={() => setReasonCode(r.code)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor:
                          reasonCode === r.code ? colors.primary : colors.surfaceSubtle,
                        borderColor: reasonCode === r.code ? colors.primary : colors.border,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        { color: reasonCode === r.code ? "#FFFFFF" : colors.textSecondary },
                      ]}
                    >
                      {r.label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              <View style={styles.switchRow}>
                <Text style={[styles.switchLabel, { color: colors.text }]}>
                  Generate validated reschedule proposal
                </Text>
                <Switch
                  value={requestReschedule}
                  onValueChange={setRequestReschedule}
                  trackColor={{ true: colors.primary, false: colors.borderStrong }}
                />
              </View>
            </>
          ) : null}

          <Text style={[styles.label, { color: colors.textSecondary }]}>
            Optional Reflection Note
          </Text>
          <TextInput
            value={note}
            onChangeText={setNote}
            placeholder="Add any context for future planning..."
            placeholderTextColor={colors.textMuted}
            multiline
            style={[
              styles.input,
              {
                backgroundColor: colors.surfaceSubtle,
                borderColor: colors.border,
                color: colors.text,
              },
            ]}
          />

          <Button
            title={submitted ? "Check-in Recorded" : "Submit Check-in"}
            variant="primary"
            onPress={handleSubmit}
            loading={submitting}
            disabled={submitted}
            style={{ marginTop: 18 }}
          />
          {submitted && !proposal ? (
            <Button
              title="Back to Home"
              variant="secondary"
              onPress={() => router.replace("/(tabs)/home")}
              style={{ marginTop: 10 }}
            />
          ) : null}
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
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  scrollContent: {
    padding: 18,
    paddingBottom: 44,
    maxWidth: 640,
    width: "100%",
    alignSelf: "center",
  },
  mascotHero: { alignItems: "center", marginBottom: 14 },
  heroTitle: { fontSize: 22, fontWeight: "900", marginTop: 4 },
  heroSub: { fontSize: 13, textAlign: "center", marginTop: 4 },
  optionGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  optionCard: { width: "48%", padding: 14, borderRadius: 20, alignItems: "center", gap: 4 },
  optionEmoji: { fontSize: 22 },
  optionText: { fontSize: 13, fontWeight: "800" },
  label: {
    fontSize: 12,
    fontWeight: "800",
    textTransform: "uppercase",
    letterSpacing: 0.4,
    marginTop: 16,
    marginBottom: 8,
  },
  chipWrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, borderWidth: 1 },
  chipText: { fontSize: 12, fontWeight: "700" },
  switchRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: 14,
  },
  switchLabel: { flex: 1, fontSize: 14, fontWeight: "600" },
  input: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 12,
    minHeight: 74,
    textAlignVertical: "top",
    fontSize: 14,
  },
  celebrateWrap: { flex: 1, alignItems: "center", justifyContent: "center", padding: 28 },
  xpBadge: { paddingHorizontal: 18, paddingVertical: 8, borderRadius: 999, marginTop: 12 },
  xpText: { fontSize: 18, fontWeight: "900" },
  celebrateTitle: { fontSize: 26, fontWeight: "900", textAlign: "center", marginTop: 16, lineHeight: 33 },
  celebrateSub: { fontSize: 14, textAlign: "center", marginTop: 8, maxWidth: 320 },
});
