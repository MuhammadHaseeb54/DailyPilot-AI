import React from "react";
import { LinearGradient } from "expo-linear-gradient";
import { StyleSheet, Text, View } from "react-native";
import Svg, { Circle, Defs, LinearGradient as SvgGrad, Path, Stop } from "react-native-svg";

import { useTheme } from "../context/ThemeContext";

const BAR_GRADIENTS: Array<readonly [string, string]> = [
  ["#34D399", "#06B6D4"],
  ["#38BDF8", "#6366F1"],
  ["#A78BFA", "#EC4899"],
  ["#FB7185", "#F59E0B"],
  ["#FBBF24", "#34D399"],
  ["#67E8F9", "#8B5CF6"],
  ["#F472B6", "#6366F1"],
];

export function ScoreArcGauge({
  score,
  maxScore = 1000,
  subtitle,
}: {
  score: number;
  maxScore?: number;
  subtitle?: string;
}) {
  const { colors, isDark } = useTheme();
  const clamped = Math.max(0, Math.min(maxScore, score));
  const pct = clamped / maxScore;
  const radius = 78;
  const cx = 100;
  const cy = 96;
  const circumference = Math.PI * radius;
  const dashOffset = circumference * (1 - pct);

  return (
    <View style={styles.gaugeWrap}>
      <Svg width={200} height={116} viewBox="0 0 200 116">
        <Defs>
          <SvgGrad id="arcGrad" x1="0%" y1="50%" x2="100%" y2="50%">
            <Stop offset="0%" stopColor="#34D399" />
            <Stop offset="50%" stopColor="#38BDF8" />
            <Stop offset="100%" stopColor="#EC4899" />
          </SvgGrad>
        </Defs>
        <Path
          d={`M ${cx - radius} ${cy} A ${radius} ${radius} 0 0 1 ${cx + radius} ${cy}`}
          stroke={isDark ? "#2F285C" : "#ECE8FB"}
          strokeWidth={18}
          strokeLinecap="round"
          fill="none"
        />
        <Path
          d={`M ${cx - radius} ${cy} A ${radius} ${radius} 0 0 1 ${cx + radius} ${cy}`}
          stroke="url(#arcGrad)"
          strokeWidth={18}
          strokeLinecap="round"
          fill="none"
          strokeDasharray={`${circumference} ${circumference}`}
          strokeDashoffset={dashOffset}
        />
      </Svg>
      <View style={styles.gaugeCenter}>
        <Text style={[styles.gaugeLabel, { color: colors.textSecondary }]}>Your Score</Text>
        <Text style={[styles.gaugeValue, { color: colors.text }]}>{Math.round(clamped)}</Text>
      </View>
      {subtitle ? (
        <Text style={[styles.gaugeSub, { color: colors.textSecondary }]}>{subtitle}</Text>
      ) : null}
    </View>
  );
}

export function TaskDonutChart({
  completed,
  partial,
  missed,
  pending,
  size = 128,
}: {
  completed: number;
  partial: number;
  missed: number;
  pending: number;
  size?: number;
}) {
  const { colors, isDark } = useTheme();
  const total = completed + partial + missed + pending;
  const strokeWidth = 18;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;

  const segments = [
    { value: completed, color: "#34D399" },
    { value: partial, color: "#FBBF24" },
    { value: missed, color: "#FB7185" },
    { value: pending, color: "#8B5CF6" },
  ];

  let accumulated = 0;

  return (
    <View style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}>
      <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke={isDark ? "#2E285A" : "#F1EEFA"}
          strokeWidth={strokeWidth}
          fill="none"
        />
        {total > 0
          ? segments.map((seg, idx) => {
              if (seg.value <= 0) return null;
              const segLen = (seg.value / total) * circumference;
              const offset = circumference * 0.25 - accumulated;
              accumulated += segLen;
              return (
                <Circle
                  key={idx}
                  cx={size / 2}
                  cy={size / 2}
                  r={radius}
                  stroke={seg.color}
                  strokeWidth={strokeWidth}
                  strokeDasharray={`${segLen} ${circumference - segLen}`}
                  strokeDashoffset={offset}
                  strokeLinecap="butt"
                  fill="none"
                />
              );
            })
          : null}
      </Svg>
      <View style={styles.donutCenter}>
        <Text style={[styles.donutValue, { color: colors.text }]}>{total}</Text>
        <Text style={[styles.donutLabel, { color: colors.textMuted }]}>Tasks</Text>
      </View>
    </View>
  );
}

export function WeeklyPillBarChart({
  trends,
}: {
  trends: Array<{ date: string; completion_rate: number; completed: number; scheduled: number }>;
}) {
  const { colors } = useTheme();
  const dayNames = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];
  return (
    <View style={styles.pillChartRow}>
      {trends.map((pt, idx) => {
        const dt = new Date(`${pt.date}T12:00:00`);
        const label = Number.isNaN(dt.getTime()) ? pt.date.slice(8) : dayNames[dt.getDay()];
        const fillPct = Math.max(14, Math.min(100, pt.completion_rate));
        const barColors = BAR_GRADIENTS[idx % BAR_GRADIENTS.length];
        return (
          <View key={pt.date} style={styles.pillCol}>
            <View style={[styles.pillTrack, { backgroundColor: colors.surfaceSubtle }]}>
              <LinearGradient
                colors={barColors}
                start={{ x: 0, y: 0 }}
                end={{ x: 0, y: 1 }}
                style={[styles.pillFill, { height: `${fillPct}%`, opacity: pt.completion_rate > 0 ? 1 : 0.35 }]}
              />
            </View>
            <Text style={[styles.pillDay, { color: colors.textSecondary }]}>{label}</Text>
          </View>
        );
      })}
    </View>
  );
}

export function MiniProgressRing({
  percent,
  color,
  valueLabel,
  caption,
}: {
  percent: number;
  color?: string;
  valueLabel: string;
  caption: string;
}) {
  const { colors, isDark } = useTheme();
  const activeColor = color ?? colors.primary;
  const size = 68;
  const strokeWidth = 6.5;
  const radius = (size - strokeWidth) / 2;
  const circ = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(100, percent));
  const offset = circ * (1 - clamped / 100);

  return (
    <View style={styles.ringItem}>
      <View style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}>
        <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
          <Circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            stroke={isDark ? "#2F295C" : "#EFEBF9"}
            strokeWidth={strokeWidth}
            fill="none"
          />
          <Circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            stroke={activeColor}
            strokeWidth={strokeWidth}
            strokeDasharray={`${circ} ${circ}`}
            strokeDashoffset={offset}
            strokeLinecap="round"
            fill="none"
            rotation="-90"
            origin={`${size / 2}, ${size / 2}`}
          />
        </Svg>
        <Text style={[styles.ringValue, { color: colors.text }]}>{valueLabel}</Text>
      </View>
      <Text style={[styles.ringCaption, { color: colors.textSecondary }]}>{caption}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  gaugeWrap: { alignItems: "center", paddingTop: 4 },
  gaugeCenter: { position: "absolute", top: 44, alignItems: "center" },
  gaugeLabel: { fontSize: 12, fontWeight: "700" },
  gaugeValue: { fontSize: 34, fontWeight: "900", letterSpacing: -1 },
  gaugeSub: { fontSize: 13, marginTop: 4, textAlign: "center" },
  donutCenter: { position: "absolute", alignItems: "center" },
  donutValue: { fontSize: 22, fontWeight: "900" },
  donutLabel: { fontSize: 11, fontWeight: "600" },
  pillChartRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-end",
    paddingHorizontal: 6,
    paddingTop: 8,
  },
  pillCol: { alignItems: "center", gap: 6, flex: 1 },
  pillTrack: {
    width: 24,
    height: 78,
    borderRadius: 12,
    justifyContent: "flex-end",
    overflow: "hidden",
    padding: 3,
  },
  pillFill: { width: "100%", borderRadius: 9 },
  pillDay: { fontSize: 11, fontWeight: "700" },
  ringItem: { alignItems: "center", flex: 1 },
  ringValue: { position: "absolute", fontSize: 13, fontWeight: "800" },
  ringCaption: { fontSize: 11, fontWeight: "700", marginTop: 6, textAlign: "center" },
});
