import React from "react";
import { StyleSheet, Text, View } from "react-native";

import { Colors, StatusColors } from "../theme/colors";
import type { ScheduleProposal } from "../types/api";
import { Badge } from "./Badge";
import { Button } from "./Button";
import { Card } from "./Card";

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
  const statusPalette = StatusColors[proposal.status] ?? {
    bg: Colors.surfaceSubtle,
    text: Colors.textSecondary,
  };

  return (
    <Card style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>
          {proposal.proposal_type === "reschedule"
            ? "Adaptive Reschedule Proposal"
            : "Smart Schedule Proposal"}
        </Text>
        <Badge label={proposal.status} bg={statusPalette.bg} color={statusPalette.text} />
      </View>

      <Text style={styles.rationale}>{proposal.rationale}</Text>

      {proposal.proposed_changes.map((chg, idx) => (
        <View key={`${chg.task_id}-${idx}`} style={styles.changeRow}>
          <Text style={styles.changeTitle}>{chg.task_title}</Text>
          <Text style={styles.changeSlot}>
            {formatShortTime(chg.proposed_start)} – {formatShortTime(chg.proposed_end)}
          </Text>
          {chg.reason ? <Text style={styles.changeReason}>{chg.reason}</Text> : null}
        </View>
      ))}

      {proposal.conflicts.length > 0 ? (
        <View style={styles.conflictBox}>
          <Text style={styles.conflictHeading}>Detected Constraints</Text>
          {proposal.conflicts.map((c, idx) => (
            <Text key={idx} style={styles.conflictText}>
              • {c.message}
            </Text>
          ))}
        </View>
      ) : null}

      {proposal.status === "pending" ? (
        <View style={styles.actions}>
          <Button
            title="Approve & Apply"
            onPress={() => onApprove(proposal.id)}
            loading={busy}
            style={{ flex: 1 }}
          />
          <Button
            title="Reject"
            variant="ghost"
            onPress={() => onReject(proposal.id)}
            disabled={busy}
            style={{ flex: 1 }}
          />
        </View>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  container: {
    borderColor: Colors.primary,
    borderWidth: 1.5,
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 8,
  },
  title: {
    fontSize: 15,
    fontWeight: "700",
    color: Colors.text,
  },
  rationale: {
    fontSize: 13,
    color: Colors.textSecondary,
    marginBottom: 10,
  },
  changeRow: {
    backgroundColor: Colors.surfaceSubtle,
    borderRadius: 10,
    padding: 10,
    marginBottom: 6,
  },
  changeTitle: {
    fontSize: 14,
    fontWeight: "600",
    color: Colors.text,
  },
  changeSlot: {
    fontSize: 13,
    fontWeight: "700",
    color: Colors.primary,
    marginTop: 2,
  },
  changeReason: {
    fontSize: 12,
    color: Colors.textMuted,
    marginTop: 2,
  },
  conflictBox: {
    backgroundColor: Colors.warningBg,
    borderRadius: 10,
    padding: 10,
    marginTop: 6,
  },
  conflictHeading: {
    fontSize: 12,
    fontWeight: "700",
    color: Colors.warning,
    marginBottom: 4,
  },
  conflictText: {
    fontSize: 12,
    color: Colors.warning,
  },
  actions: {
    flexDirection: "row",
    gap: 10,
    marginTop: 12,
  },
});
