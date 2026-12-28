import React, { useCallback, useEffect, useState } from "react";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";

import { Card } from "../src/components/Card";
import { ScoreArcGauge, TaskDonutChart, WeeklyPillBarChart } from "../src/components/Charts";
import { PilotMascot } from "../src/components/PilotMascot";
import { ErrorBanner, LoadingView } from "../src/components/StateViews";
import { useTheme } from "../src/context/ThemeContext";
import { daypilotApi } from "../src/services/daypilotApi";
import type { DailyInsight, WeeklyInsight } from "../src/types/api";

export default function AnalyticsScreen() {
  const { colors, gradients } = useTheme();
  const [daily, setDaily] = useState<DailyInsight | null>(null);
  const [weekly, setWeekly] = useState<WeeklyInsight | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadAnalytics = useCallback(async () => {
    try {
      setError(null);
      const [d, w] = await Promise.all([
        daypilotApi.getDailyInsights(),
        daypilotApi.getWeeklyInsights(),
      ]);
      setDaily(d);
      setWeekly(w);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load productivity analytics.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics]);

  if (loading) return <LoadingView message="Analyzing your productivity history..." />;

  const weekRate = weekly?.completion_rate ?? 0;
  const streak = weekly?.consistency_streak_days ?? 0;
  const productivityScore = Math.min(1000, Math.round(weekRate * 8 + streak * 30));
  const pendingCount = Math.max(
    0,
    (weekly?.total_scheduled ?? 0) -
      (weekly?.total_completed ?? 0) -
      (weekly?.total_partial ?? 0) -
      (weekly?.total_missed ?? 0) -
      (weekly?.total_no_response ?? 0)
  );

  const tipStyles = [
    { bg: colors.coral, rowBg: colors.bentoCoralBg, icon: "bulb" as const },
    { bg: colors.amber, rowBg: colors.bentoAmberBg, icon: "flash" as const },
    { bg: colors.primary, rowBg: colors.bentoPurpleBg, icon: "time" as const },
    { bg: colors.mint, rowBg: colors.bentoMintBg, icon: "leaf" as const },
  ];

  return (
    <LinearGradient colors={gradients.pageBg} style={{ flex: 1 }}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              loadAnalytics();
            }}
          />
        }
      >
        {error ? <ErrorBanner message={error} onRetry={loadAnalytics} /> : null}

        <Card style={{ alignItems: "center" }}>
          <PilotMascot mood={weekRate >= 60 ? "celebrate" : "calm"} size={78} />
          <ScoreArcGauge
            score={productivityScore}
            subtitle={`7-day completion rate ${weekRate}% • ${streak}-day consistency streak`}
          />
        </Card>

        <Card>
          <View style={styles.donutRow}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.cardHeading, { color: colors.text }]}>Weekly Tasks</Text>
              <Text style={[styles.bigCount, { color: colors.mint }]}>
                {weekly?.total_completed ?? 0}
              </Text>
              <Text style={[styles.subLabel, { color: colors.textMuted }]}>Completed</Text>
              <Text style={[styles.bigCount, { fontSize: 20, marginTop: 10, color: colors.coral }]}>
                {(weekly?.total_missed ?? 0) + (weekly?.total_partial ?? 0)}
              </Text>
              <Text style={[styles.subLabel, { color: colors.textMuted }]}>Missed / Partial</Text>
            </View>
            <TaskDonutChart
              completed={weekly?.total_completed ?? 0}
              partial={weekly?.total_partial ?? 0}
              missed={(weekly?.total_missed ?? 0) + (weekly?.total_no_response ?? 0)}
              pending={pendingCount}
            />
          </View>
          <View style={[styles.legendRow, { borderTopColor: colors.border }]}>
            <Text style={[styles.legendItem, { color: colors.textSecondary }]}>
              🟢 Done ({weekly?.total_completed ?? 0})
            </Text>
            <Text style={[styles.legendItem, { color: colors.textSecondary }]}>
              🟡 Partial ({weekly?.total_partial ?? 0})
            </Text>
            <Text style={[styles.legendItem, { color: colors.textSecondary }]}>
              🔴 Missed ({weekly?.total_missed ?? 0})
            </Text>
            <Text style={[styles.legendItem, { color: colors.textSecondary }]}>
              🟣 Today ({daily?.completion_rate ?? 0}%)
            </Text>
          </View>
        </Card>

        <Card>
          <Text style={[styles.cardHeading, { color: colors.text }]}>7-Day Completion Rhythm</Text>
          {weekly?.daily_trends ? <WeeklyPillBarChart trends={weekly.daily_trends} /> : null}
        </Card>

        <Card>
          <Text style={[styles.cardHeading, { color: colors.text }]}>Top Missed-Task Reasons</Text>
          {weekly && weekly.top_missed_reasons.length > 0 ? (
            weekly.top_missed_reasons.map((r) => (
              <View
                key={r.reason_code}
                style={[styles.reasonRow, { borderBottomColor: colors.border }]}
              >
                <Text style={[styles.reasonName, { color: colors.text }]}>
                  {r.reason_code.replace(/_/g, " ")}
                </Text>
                <View style={[styles.reasonPill, { backgroundColor: colors.coralLight }]}>
                  <Text style={[styles.reasonCount, { color: colors.danger }]}>{r.count}x</Text>
                </View>
              </View>
            ))
          ) : (
            <Text style={[styles.muted, { color: colors.textMuted }]}>
              No missed-task reasons recorded in the last 7 days.
            </Text>
          )}
        </Card>

        <Card>
          <Text style={[styles.cardHeading, { color: colors.text }]}>Tips &apos;n&apos; Insights</Text>
          {weekly?.recommendations.map((rec, idx) => {
            const theme = tipStyles[idx % tipStyles.length];
            return (
              <View key={idx} style={[styles.tipRow, { backgroundColor: theme.rowBg }]}>
                <View style={[styles.tipIcon, { backgroundColor: theme.bg }]}>
                  <Ionicons name={theme.icon} size={18} color="#FFFFFF" />
                </View>
                <Text style={[styles.tipText, { color: colors.text }]}>{rec}</Text>
              </View>
            );
          })}
        </Card>
      </ScrollView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  scrollContent: {
    padding: 18,
    paddingBottom: 48,
    maxWidth: 640,
    width: "100%",
    alignSelf: "center",
  },
  cardHeading: { fontSize: 16, fontWeight: "900", marginBottom: 10 },
  donutRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  bigCount: { fontSize: 28, fontWeight: "900" },
  subLabel: { fontSize: 12, fontWeight: "700" },
  legendRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
    marginTop: 14,
    paddingTop: 10,
    borderTopWidth: 1,
  },
  legendItem: { fontSize: 12, fontWeight: "700" },
  reasonRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 8,
    borderBottomWidth: 1,
  },
  reasonName: { fontSize: 14, fontWeight: "700", textTransform: "capitalize" },
  reasonPill: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  reasonCount: { fontSize: 12, fontWeight: "800" },
  muted: { fontSize: 13 },
  tipRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginBottom: 10,
    padding: 12,
    borderRadius: 18,
  },
  tipIcon: { width: 38, height: 38, borderRadius: 13, alignItems: "center", justifyContent: "center" },
  tipText: { flex: 1, fontSize: 13, lineHeight: 19, fontWeight: "700" },
});
