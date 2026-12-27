import React, { useCallback, useEffect, useState } from "react";
import { RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";

import { Card } from "../src/components/Card";
import { ErrorBanner, LoadingView } from "../src/components/StateViews";
import { daypilotApi } from "../src/services/daypilotApi";
import { Colors } from "../src/theme/colors";
import type { DailyInsight, WeeklyInsight } from "../src/types/api";

export default function AnalyticsScreen() {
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

  if (loading) return <LoadingView message="Analyzing your task history..." />;

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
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

      <View style={styles.kpiRow}>
        <Card style={styles.kpiCard}>
          <Text style={styles.kpiLabel}>Today</Text>
          <Text style={styles.kpiValue}>{daily?.completion_rate ?? 0}%</Text>
          <Text style={styles.kpiSub}>
            {daily?.completed_count ?? 0}/{daily?.total_scheduled ?? 0} done
          </Text>
        </Card>
        <Card style={styles.kpiCard}>
          <Text style={styles.kpiLabel}>7-Day Rate</Text>
          <Text style={styles.kpiValue}>{weekly?.completion_rate ?? 0}%</Text>
          <Text style={styles.kpiSub}>
            {weekly?.consistency_streak_days ?? 0}d streak
          </Text>
        </Card>
      </View>

      <Card>
        <Text style={styles.sectionTitle}>7-Day Completion Trend</Text>
        {weekly?.daily_trends.map((pt) => (
          <View key={pt.date} style={styles.barRow}>
            <Text style={styles.barDate}>{pt.date.slice(5)}</Text>
            <View style={styles.barTrack}>
              <View style={[styles.barFill, { width: `${Math.min(100, pt.completion_rate)}%` }]} />
            </View>
            <Text style={styles.barPct}>{pt.completion_rate}%</Text>
          </View>
        ))}
      </Card>

      <Card>
        <Text style={styles.sectionTitle}>Top Missed-Task Reasons</Text>
        {weekly && weekly.top_missed_reasons.length > 0 ? (
          weekly.top_missed_reasons.map((r) => (
            <View key={r.reason_code} style={styles.reasonRow}>
              <Text style={styles.reasonName}>{r.reason_code.replace(/_/g, " ")}</Text>
              <Text style={styles.reasonCount}>{r.count}x</Text>
            </View>
          ))
        ) : (
          <Text style={styles.muted}>No missed-task reasons recorded in the last 7 days.</Text>
        )}
      </Card>

      <Card>
        <Text style={styles.sectionTitle}>Personalized Recommendations</Text>
        {weekly?.recommendations.map((rec, idx) => (
          <Text key={idx} style={styles.recText}>
            • {rec}
          </Text>
        ))}
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  kpiRow: { flexDirection: "row", gap: 10 },
  kpiCard: { flex: 1, alignItems: "center" },
  kpiLabel: { fontSize: 12, fontWeight: "700", color: Colors.textMuted },
  kpiValue: { fontSize: 28, fontWeight: "900", color: Colors.primary, marginVertical: 4 },
  kpiSub: { fontSize: 12, color: Colors.textSecondary },
  sectionTitle: { fontSize: 15, fontWeight: "800", color: Colors.text, marginBottom: 10 },
  barRow: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 8 },
  barDate: { width: 44, fontSize: 12, fontWeight: "600", color: Colors.textSecondary },
  barTrack: {
    flex: 1,
    height: 10,
    backgroundColor: Colors.surfaceSubtle,
    borderRadius: 6,
    overflow: "hidden",
  },
  barFill: { height: "100%", backgroundColor: Colors.primary, borderRadius: 6 },
  barPct: { width: 44, textAlign: "right", fontSize: 12, fontWeight: "700", color: Colors.text },
  reasonRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  reasonName: { fontSize: 13, color: Colors.text, textTransform: "capitalize" },
  reasonCount: { fontSize: 13, fontWeight: "700", color: Colors.danger },
  muted: { fontSize: 13, color: Colors.textMuted },
  recText: { fontSize: 13, color: Colors.textSecondary, marginBottom: 6, lineHeight: 19 },
});
