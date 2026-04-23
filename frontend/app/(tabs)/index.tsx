import React, { useCallback, useState } from "react";
import { View, Text, StyleSheet, ScrollView, RefreshControl, TouchableOpacity } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { api } from "../../src/api";
import { useAuth } from "../../src/AuthContext";
import { COLORS, SPACING } from "../../src/theme";

export default function Home() {
  const { user } = useAuth();
  const router = useRouter();
  const [totals, setTotals] = useState({ calories: 0, protein_g: 0, carbs_g: 0, fat_g: 0 });
  const [workoutCount, setWorkoutCount] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [nudges, setNudges] = useState<any[]>([]);

  const CAL_TARGET = user?.targets?.calorie_target || 2400;
  const PROTEIN_TARGET = user?.targets?.protein_g || 160;
  const CARBS_TARGET = user?.targets?.carbs_g || 280;
  const FAT_TARGET = user?.targets?.fat_g || 80;

  const load = useCallback(async () => {
    try {
      const [f, w, n] = await Promise.all([api.get("/food"), api.get("/workouts"), api.get("/coach/nudges")]);
      setTotals(f.data.totals);
      setWorkoutCount(w.data.total);
      setNudges(n.data.items || []);
    } catch { /* ignore */ }
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const onRefresh = async () => { setRefreshing(true); await load(); setRefreshing(false); };

  const pct = Math.min(1, totals.calories / CAL_TARGET);
  const remaining = Math.max(0, CAL_TARGET - Math.round(totals.calories));

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={COLORS.primary} />}>
        <View style={styles.headerRow}>
          <View>
            <Text style={styles.hello}>HELLO</Text>
            <Text style={styles.name}>{(user?.name || "ATHLETE").toUpperCase()}</Text>
          </View>
          {user?.is_premium && (
            <View style={styles.premiumPill} testID="premium-badge">
              <Ionicons name="flash" size={12} color={COLORS.premiumText} />
              <Text style={styles.premiumPillText}>ELITE</Text>
            </View>
          )}
        </View>

        {nudges.map((n, i) => (
          <View key={i} testID={`coach-nudge-${n.type}`}
            style={[styles.nudgeCard,
              n.severity === "high" && { borderColor: COLORS.tracker },
              n.severity === "medium" && { borderColor: COLORS.primary }]}>
            <View style={styles.nudgeIcon}>
              <Ionicons
                name={n.type === "refeed" ? "restaurant" : n.type === "deload" ? "barbell" : n.type === "streak" ? "flame" : "trophy"}
                size={18}
                color={n.severity === "high" ? COLORS.tracker : COLORS.primary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.nudgeTitle}>{n.title}</Text>
              <Text style={styles.nudgeBody}>{n.body}</Text>
            </View>
          </View>
        ))}

        <View style={styles.card}>
          <Text style={styles.cardLabel}>TODAY&apos;S FUEL</Text>
          <View style={styles.calorieRow}>
            <View style={styles.ringOuter}>
              <View style={[styles.ringFill, { width: `${pct * 100}%` }]} />
            </View>
          </View>
          <View style={styles.calStats}>
            <View>
              <Text style={styles.bigNum} testID="calories-consumed">{Math.round(totals.calories)}</Text>
              <Text style={styles.smallLabel}>CONSUMED</Text>
            </View>
            <View style={{ alignItems: "flex-end" }}>
              <Text style={styles.bigNum}>{remaining}</Text>
              <Text style={styles.smallLabel}>REMAINING / {CAL_TARGET}</Text>
            </View>
          </View>
          <View style={styles.macroRow}>
            <Macro label="PROTEIN" value={totals.protein_g} target={PROTEIN_TARGET} color={COLORS.tracker} />
            <Macro label="CARBS" value={totals.carbs_g} target={CARBS_TARGET} color={COLORS.primary} />
            <Macro label="FAT" value={totals.fat_g} target={FAT_TARGET} color={COLORS.premium} />
          </View>
        </View>

        <TouchableOpacity style={styles.card} onPress={() => router.push("/(tabs)/workouts")}>
          <Text style={styles.cardLabel}>TRAINING LOG</Text>
          <Text style={styles.bigNum}>{workoutCount}</Text>
          <Text style={styles.smallLabel}>TOTAL SESSIONS LOGGED</Text>
        </TouchableOpacity>

        {!user?.is_premium && false && (
          <TouchableOpacity testID="home-upgrade-cta" style={styles.premiumCard} onPress={() => router.push("/premium")}>
            <Ionicons name="flash" size={22} color={COLORS.premiumText} />
            <View style={{ flex: 1, marginLeft: SPACING.md }}>
              <Text style={styles.premiumTitle}>UNLOCK ELITE</Text>
              <Text style={styles.premiumSub}>AI food search, macros, plans, water + more</Text>
            </View>
            <Ionicons name="chevron-forward" size={20} color={COLORS.premiumText} />
          </TouchableOpacity>
        )}

        <TouchableOpacity testID="wrap-up-cta" style={styles.wrapUpCard} onPress={() => router.push("/wrap-up")}>
          <View style={styles.wrapIcon}>
            <Ionicons name="sparkles" size={20} color={COLORS.tracker} />
          </View>
          <View style={{ flex: 1, marginLeft: SPACING.md }}>
            <Text style={styles.wrapTitle}>WEEKLY RECAP</Text>
            <Text style={styles.wrapSub}>Your last 7 days, story style</Text>
          </View>
          <Ionicons name="chevron-forward" size={20} color={COLORS.textMuted} />
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}

function Macro({ label, value, target, color }: { label: string; value: number; target: number; color: string }) {
  const pct = Math.min(1, (value || 0) / target);
  return (
    <View style={{ flex: 1 }}>
      <Text style={[styles.macroLabel, { color }]}>{label}</Text>
      <Text style={styles.macroVal}>{Math.round(value)}<Text style={styles.macroTarget}>/{target}G</Text></Text>
      <View style={styles.macroTrack}><View style={[styles.macroFill, { backgroundColor: color, width: `${pct * 100}%` }]} /></View>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.background },
  scroll: { padding: SPACING.md, paddingBottom: SPACING.xl },
  headerRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: SPACING.md },
  hello: { color: COLORS.textMuted, fontSize: 11, letterSpacing: 3 },
  name: { color: COLORS.text, fontSize: 28, fontWeight: "900", letterSpacing: -0.5 },
  premiumPill: { flexDirection: "row", alignItems: "center", backgroundColor: COLORS.premium, paddingHorizontal: 10, paddingVertical: 6, gap: 4 },
  premiumPillText: { color: COLORS.premiumText, fontSize: 11, fontWeight: "900", letterSpacing: 2 },
  card: { backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border, padding: SPACING.md, marginBottom: SPACING.md },
  cardLabel: { color: COLORS.textMuted, fontSize: 10, letterSpacing: 3, marginBottom: SPACING.sm },
  bigNum: { color: COLORS.text, fontSize: 40, fontWeight: "900", letterSpacing: -1 },
  smallLabel: { color: COLORS.textMuted, fontSize: 10, letterSpacing: 2, marginTop: 2 },
  calorieRow: { marginVertical: SPACING.sm },
  ringOuter: { height: 10, backgroundColor: COLORS.surfaceHighlight, overflow: "hidden" },
  ringFill: { height: 10, backgroundColor: COLORS.tracker },
  calStats: { flexDirection: "row", justifyContent: "space-between", marginTop: SPACING.sm },
  macroRow: { flexDirection: "row", gap: SPACING.sm, marginTop: SPACING.md },
  macroLabel: { fontSize: 9, letterSpacing: 2, fontWeight: "900" },
  macroVal: { color: COLORS.text, fontSize: 18, fontWeight: "900", marginTop: 2 },
  macroTarget: { color: COLORS.textMuted, fontSize: 10, fontWeight: "600" },
  macroTrack: { height: 4, backgroundColor: COLORS.surfaceHighlight, marginTop: 4 },
  macroFill: { height: 4 },
  premiumCard: { backgroundColor: COLORS.premium, padding: SPACING.md, flexDirection: "row", alignItems: "center" },
  premiumTitle: { color: COLORS.premiumText, fontWeight: "900", letterSpacing: 2, fontSize: 14 },
  premiumSub: { color: COLORS.premiumText, fontSize: 12, marginTop: 2, opacity: 0.9 },
  wrapUpCard: { flexDirection: "row", alignItems: "center", backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.tracker, padding: SPACING.md, marginBottom: SPACING.md },
  wrapIcon: { width: 40, height: 40, alignItems: "center", justifyContent: "center", backgroundColor: COLORS.surfaceHighlight },
  wrapTitle: { color: COLORS.text, fontWeight: "900", letterSpacing: 2, fontSize: 13 },
  wrapSub: { color: COLORS.textMuted, fontSize: 12, marginTop: 2 },
  nudgeCard: { flexDirection: "row", alignItems: "flex-start", gap: SPACING.sm, backgroundColor: COLORS.surface, borderLeftWidth: 3, borderColor: COLORS.border, padding: SPACING.md, marginBottom: SPACING.sm },
  nudgeIcon: { width: 32, height: 32, alignItems: "center", justifyContent: "center" },
  nudgeTitle: { color: COLORS.text, fontWeight: "900", letterSpacing: 1.5, fontSize: 12 },
  nudgeBody: { color: COLORS.textMuted, fontSize: 12, marginTop: 4, lineHeight: 17 },
});
