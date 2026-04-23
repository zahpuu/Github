import React, { useEffect, useState } from "react";
import { View, Text, StyleSheet, ActivityIndicator, TouchableOpacity, ScrollView } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { api } from "../src/api";
import { COLORS, SPACING } from "../src/theme";

export default function WrapUp() {
  const router = useRouter();
  const [data, setData] = useState<any>(null);

  useEffect(() => {
    (async () => {
      try { const r = await api.get("/wrap-up"); setData(r.data); } catch { /* ignore */ }
    })();
  }, []);

  if (!data) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.loading}><ActivityIndicator color={COLORS.primary} size="large" /></View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={{ padding: SPACING.lg, paddingBottom: SPACING.xxl }}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => router.back()} testID="wrap-close"><Ionicons name="close" size={28} color={COLORS.text} /></TouchableOpacity>
          <Text style={styles.period}>{data.period}</Text>
          <View style={{ width: 28 }} />
        </View>

        <View style={styles.hero}>
          <Text style={styles.heroLbl}>THIS WEEK YOU</Text>
          <Text style={styles.heroMetric}>{data.workout_count}</Text>
          <Text style={styles.heroCap}>GYM SESSIONS</Text>
          <View style={styles.redAccent} />
        </View>

        <View style={styles.statGrid}>
          <Stat label="TOTAL SETS" value={data.total_sets.toLocaleString()} />
          <Stat label="VOLUME" value={`${(data.total_volume_kg / 1000).toFixed(1)}T`} subtitle="TONNES MOVED" />
        </View>

        {data.biggest_pr && (
          <View style={styles.prCard}>
            <View style={styles.prHeader}>
              <Ionicons name="trophy" size={20} color={COLORS.tracker} />
              <Text style={styles.prHeadTxt}>BIGGEST PR</Text>
            </View>
            <Text style={styles.prExercise}>{data.biggest_pr.exercise}</Text>
            <Text style={styles.prValue}>
              {data.biggest_pr.new_1rm_kg}kg 1RM
              <Text style={styles.prGain}>  +{data.biggest_pr.gain_kg}kg</Text>
            </Text>
            <Text style={styles.prFrom}>up from {data.biggest_pr.prev_1rm_kg}kg</Text>
          </View>
        )}

        {data.prs_count > 0 && (
          <View style={styles.inlineStat}>
            <Ionicons name="medal" size={18} color={COLORS.primary} />
            <Text style={styles.inlineTxt}>
              <Text style={styles.inlineBig}>{data.prs_count}</Text> exercise PR{data.prs_count > 1 ? "s" : ""} this week
            </Text>
          </View>
        )}

        <View style={styles.statGrid}>
          <Stat label="AVG CALORIES" value={data.avg_daily_calories.toLocaleString()} subtitle="KCAL/DAY" />
          <Stat label="AVG PROTEIN" value={`${data.avg_daily_protein_g}g`} subtitle="PER DAY" />
        </View>

        {data.weight_change_kg != null && (
          <View style={[styles.weightCard, data.weight_change_kg <= 0 ? { borderColor: COLORS.primary } : { borderColor: COLORS.tracker }]}>
            <Text style={styles.weightLbl}>WEIGHT TREND</Text>
            <Text style={styles.weightVal}>
              {data.weight_change_kg > 0 ? "+" : ""}{data.weight_change_kg.toFixed(1)} kg
            </Text>
            <Text style={styles.weightSub}>{data.weight_change_kg === 0 ? "Rock steady" : data.weight_change_kg < 0 ? "Cutting progress 🔻" : "Bulking up 🔺"}</Text>
          </View>
        )}

        <View style={styles.footerCta}>
          <Text style={styles.footerTxt}>KEEP GRINDING.</Text>
          <Text style={styles.footerSub}>NEW WEEK. NEW PRs.</Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function Stat({ label, value, subtitle }: { label: string; value: string; subtitle?: string }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statLbl}>{label}</Text>
      <Text style={styles.statVal}>{value}</Text>
      {subtitle && <Text style={styles.statSub}>{subtitle}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.background },
  loading: { flex: 1, alignItems: "center", justifyContent: "center" },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  period: { color: COLORS.textMuted, fontSize: 11, letterSpacing: 3, fontWeight: "900" },
  hero: { marginTop: SPACING.lg, padding: SPACING.lg, backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border },
  heroLbl: { color: COLORS.textMuted, fontSize: 11, letterSpacing: 3, fontWeight: "900" },
  heroMetric: { color: COLORS.text, fontSize: 96, fontWeight: "900", letterSpacing: -4, lineHeight: 96 },
  heroCap: { color: COLORS.tracker, fontSize: 14, letterSpacing: 3, fontWeight: "900", marginTop: SPACING.xs },
  redAccent: { height: 6, width: 72, backgroundColor: COLORS.tracker, marginTop: SPACING.sm },
  statGrid: { flexDirection: "row", gap: SPACING.sm, marginTop: SPACING.md },
  stat: { flex: 1, padding: SPACING.md, backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border },
  statLbl: { color: COLORS.textMuted, fontSize: 10, letterSpacing: 2, fontWeight: "900" },
  statVal: { color: COLORS.text, fontSize: 28, fontWeight: "900", marginTop: 4, letterSpacing: -0.5 },
  statSub: { color: COLORS.textMuted, fontSize: 10, letterSpacing: 1, marginTop: 2 },
  prCard: { marginTop: SPACING.md, padding: SPACING.lg, backgroundColor: COLORS.surfaceHighlight, borderLeftWidth: 4, borderLeftColor: COLORS.tracker },
  prHeader: { flexDirection: "row", alignItems: "center", gap: 6 },
  prHeadTxt: { color: COLORS.tracker, fontSize: 11, letterSpacing: 3, fontWeight: "900" },
  prExercise: { color: COLORS.text, fontSize: 18, fontWeight: "900", marginTop: SPACING.sm, letterSpacing: 0.5 },
  prValue: { color: COLORS.text, fontSize: 32, fontWeight: "900", marginTop: 2, letterSpacing: -1 },
  prGain: { color: COLORS.tracker, fontSize: 16 },
  prFrom: { color: COLORS.textMuted, fontSize: 12, marginTop: 4 },
  inlineStat: { flexDirection: "row", alignItems: "center", gap: SPACING.sm, marginTop: SPACING.md, padding: SPACING.md, backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border },
  inlineTxt: { color: COLORS.text, fontSize: 14 },
  inlineBig: { fontWeight: "900", color: COLORS.primary, fontSize: 18 },
  weightCard: { marginTop: SPACING.md, padding: SPACING.lg, backgroundColor: COLORS.surface, borderWidth: 2 },
  weightLbl: { color: COLORS.textMuted, fontSize: 10, letterSpacing: 3, fontWeight: "900" },
  weightVal: { color: COLORS.text, fontSize: 40, fontWeight: "900", marginTop: 4, letterSpacing: -1 },
  weightSub: { color: COLORS.textMuted, fontSize: 12, marginTop: 2 },
  footerCta: { marginTop: SPACING.xl, alignItems: "center" },
  footerTxt: { color: COLORS.text, fontSize: 24, fontWeight: "900", letterSpacing: -0.5 },
  footerSub: { color: COLORS.tracker, fontSize: 12, letterSpacing: 3, fontWeight: "900", marginTop: 4 },
});
