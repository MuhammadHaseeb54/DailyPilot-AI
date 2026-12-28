import React from "react";
import { LinearGradient } from "expo-linear-gradient";
import { StyleSheet, Text, View } from "react-native";

import { useTheme } from "../context/ThemeContext";
import type { ScheduleProposal } from "../types/api";
import { Badge } from "./Badge";
import { Button } from "./Button";

function formatShortTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  } catch {
    return iso;
  }
}

export function ProposalCard({
  proposal,
  onApprove,
  onReject,
  busy = false,
}: {
  proposal: ScheduleProposal;
  onApprove: (id: string) => void;
  onReject: (id: string) => void;
  busy?: boolean;
}) {
  const { colors, gradients, shadows, statusColors } = useTheme();
  const statusPalette = statusColors[proposal.status] ?? {
    bg: colors.surfaceSubtle,
    text: colors.textSecondary,
  };

  return (
    <View
      style={[
        styles.outer,
        { backgroundColor: colors.surface, borderColor: colors.borderStrong },
        shadows.card,
      ]}
    >
      <LinearGradient
        colors={gradients.aiBanner}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 0 }}
        style={styles.headerBanner}
      >
        <Text style={styles.title}>
          {proposal.proposal_type === "reschedule"
            ? "✨ Adaptive Reschedule Proposal"
            : "✨ Smart Schedule Proposal"}
        </Text>
        <Badge label={proposal.status} bg="rgba(255,255,255,0.92)" color={statusPalette.text} />
      </LinearGradient>

      <View style={styles.body}>
        <Text style={[styles.rationale, { color: colors.textSecondary }]}>{proposal.rationale}</Text>

        {proposal.proposed_changes.map((chg, idx) => (
          <View
            key={`${chg.task_id}-${idx}`}
            style={[styles.changeRow, { backgroundColor: colors.primarySoft }]}
          >
            <View style={[styles.changeStrip, { backgroundColor: colors.primary }]} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.changeTitle, { color: colors.text }]}>{chg.task_title}</Text>
              <Text style={[styles.changeSlot, { color: colors.primaryDark }]}>
                {formatShortTime(chg.proposed_start)} – {formatShortTime(chg.proposed_end)}
              </Text>
              {chg.reason ? (
                <Text style={[styles.changeReason, { color: colors.textSecondary }]}>
                  {chg.reason}
                </Text>
              ) : null}
            </View>
          </View>
        ))}

        {proposal.conflicts.length > 0 ? (
          <View style={[styles.conflictBox, { backgroundColor: colors.amberLight }]}>
            <Text style={[styles.conflictHeading, { color: colors.warning }]}>Constraints Noted</Text>
            {proposal.conflicts.map((c, idx) => (
              <Text key={idx} style={[styles.conflictText, { color: colors.warning }]}>
                • {c.message}
              </Text>
            ))}
          </View>
        ) : null}

        {proposal.status === "pending" ? (
          <View style={styles.actions}>
            <Button
              title="Approve & Apply"
              variant="mint"
              onPress={() => onApprove(proposal.id)}
              loading={busy}
              style={{ flex: 1.2 }}
            />
            <Button
              title="Reject"
              variant="ghost"
              onPress={() => onReject(proposal.id)}
              disabled={busy}
              style={{ flex: 0.8 }}
            />
          </View>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  outer: { borderRadius: 24, overflow: "hidden", marginBottom: 14, borderWidth: 1.5 },
  headerBanner: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
  },
  title: { fontSize: 14, fontWeight: "800", color: "#FFFFFF", flex: 1 },
  body: { padding: 16 },
  rationale: { fontSize: 13, lineHeight: 19, marginBottom: 10 },
  changeRow: {
    flexDirection: "row",
    borderRadius: 16,
    padding: 12,
    marginBottom: 8,
    gap: 10,
    alignItems: "center",
  },
  changeStrip: { width: 4, height: "90%", borderRadius: 4 },
  changeTitle: { fontSize: 14, fontWeight: "800" },
  changeSlot: { fontSize: 13, fontWeight: "700", marginTop: 2 },
  changeReason: { fontSize: 12, marginTop: 2 },
  conflictBox: { borderRadius: 14, padding: 12, marginTop: 6 },
  conflictHeading: { fontSize: 12, fontWeight: "800", marginBottom: 4 },
  conflictText: { fontSize: 12, lineHeight: 17 },
  actions: { flexDirection: "row", gap: 10, marginTop: 14 },
});
