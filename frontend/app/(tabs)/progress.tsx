import React, { useCallback, useState } from "react";
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, TextInput, Alert, Platform, KeyboardAvoidingView } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";
import { Ionicons, Feather } from "@expo/vector-icons";
import { api, formatApiError } from "../../src/api";
import { useAuth } from "../../src/AuthContext";
import { COLORS, SPACING } from "../../src/theme";

export default function Progress() {
  const { user } = useAuth();
  const router = useRouter();
  const [weights, setWeights] = useState<{ date: string; weight_kg: number }[]>([]);
  const [newW, setNewW] = useState("");
  const [glasses, setGlasses] = useState(0);
  const [totals, setTotals] = useState({ calories: 0, protein_g: 0, carbs_g: 0, fat_g: 0 });
  const [strength, setStrength] = useState<any[]>([]);

  const load = useCallback(async () => {
    try {
      const w = await api.get("/weight"); setWeights(w.data.items);
      const f = await api.get("/food"); setTotals(f.data.totals);
      const p = await api.get("/exercises/progression"); setStrength(p.data.items || []);
      if (user?.is_premium) { const wa = await api.get("/water"); setGlasses(wa.data.glasses || 0); }
    } catch { /* ignore */ }
  }, [user?.is_premium]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const addWeight = async () => {
    const v = parseFloat(newW);
    if (!v || v <= 0) { Alert.alert("Invalid", "Enter a valid weight"); return; }
    try { await api.post("/weight", { weight_kg: v }); setNewW(""); load(); }
    catch (e) { Alert.alert("Error", formatApiError(e)); }
  };

  const setWater = async (g: number) => {
    if (!user?.is_premium) { router.push("/premium"); return; }
    try { await api.post("/water", { glasses: g }); setGlasses(g); } catch (e) { Alert.alert("Error", formatApiError(e)); }
  };

  const min = weights.length ? Math.min(...weights.map((w) => w.weight_kg)) : 0;
  const max = weights.length ? Math.max(...weights.map((w) => w.weight_kg)) : 0;
  const range = max - min || 1;

  const totalMacroG = totals.protein_g + totals.carbs_g + totals.fat_g || 1;
  const pP = (totals.protein_g / totalMacroG) * 100;
  const pC = (totals.carbs_g / totalMacroG) * 100;
  const pF = (totals.fat_g / totalMacroG) * 100;

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={{ padding: SPACING.md, paddingBottom: SPACING.xl }}
        keyboardShouldPersistTaps="handled">
        <Text style={styles.title}>PROGRESS</Text>

        <View style={styles.card}>
          <Text style={styles.cardLabel}>BODY WEIGHT (KG)</Text>
          <View style={styles.chart}>
            {weights.length === 0 ? <Text style={styles.empty}>No data. Log your weight below.</Text> :
              <View style={styles.chartRow}>
                {weights.slice(-14).map((w, i) => {
                  const h = 80 * ((w.weight_kg - min) / range || 0.2) + 10;
                  return <View key={i} style={[styles.bar, { height: h }]} />;
                })}
              </View>}
          </View>
          <View style={styles.weightInputRow}>
            <TextInput testID="weight-input" value={newW} onChangeText={setNewW}
              keyboardType={Platform.OS === "ios" ? "decimal-pad" : "numeric"}
              inputMode="decimal"
              returnKeyType="done"
              style={styles.input} placeholder="e.g. 75.5" placeholderTextColor={COLORS.textDim} />
            <TouchableOpacity testID="log-weight-btn" style={styles.smallBtn} onPress={addWeight}>
              <Text style={styles.smallBtnText}>LOG</Text>
            </TouchableOpacity>
          </View>
        </View>

        <View style={styles.card}>
          <View style={styles.rowBetween}>
            <Text style={styles.cardLabel}>MACRO BREAKDOWN</Text>
            {!user?.is_premium && <Ionicons name="lock-closed" size={14} color={COLORS.premium} />}
          </View>
          {user?.is_premium ? (
            <>
              <View style={styles.macroBar}>
                <View style={{ backgroundColor: COLORS.tracker, width: `${pP}%`, height: 14 }} />
                <View style={{ backgroundColor: COLORS.primary, width: `${pC}%`, height: 14 }} />
                <View style={{ backgroundColor: COLORS.premium, width: `${pF}%`, height: 14 }} />
              </View>
              <View style={{ flexDirection: "row", justifyContent: "space-between", marginTop: SPACING.sm }}>
                <Text style={[styles.legend, { color: COLORS.tracker }]}>● PROTEIN {Math.round(pP)}%</Text>
                <Text style={[styles.legend, { color: COLORS.primary }]}>● CARBS {Math.round(pC)}%</Text>
                <Text style={[styles.legend, { color: COLORS.premium }]}>● FAT {Math.round(pF)}%</Text>
              </View>
            </>
          ) : (
            <TouchableOpacity onPress={() => router.push("/premium")} testID="macro-lock">
              <Text style={styles.lockMsg}>Unlock macro breakdown charts with Elite.</Text>
            </TouchableOpacity>
          )}
        </View>

        <View style={styles.card}>
          <View style={styles.rowBetween}>
            <Text style={styles.cardLabel}>WATER INTAKE</Text>
            {!user?.is_premium && <Ionicons name="lock-closed" size={14} color={COLORS.premium} />}
          </View>
          {user?.is_premium ? (
            <>
              <Text style={styles.bigNum}>{glasses}<Text style={styles.smallLabel}> / 8 GLASSES</Text></Text>
              <View style={styles.glassRow}>
                {[1,2,3,4,5,6,7,8].map((g) => (
                  <TouchableOpacity key={g} testID={`water-glass-${g}`} style={styles.glass} onPress={() => setWater(g)}>
                    <Feather name="droplet" size={22} color={g <= glasses ? COLORS.tracker : COLORS.textDim} />
                  </TouchableOpacity>
                ))}
              </View>
            </>
          ) : (
            <TouchableOpacity onPress={() => router.push("/premium")} testID="water-lock">
              <Text style={styles.lockMsg}>Track your hydration with Elite.</Text>
            </TouchableOpacity>
          )}
        </View>

        <TouchableOpacity style={styles.plansBtn} onPress={() => user?.is_premium ? router.push("/plans") : router.push("/premium")} testID="plans-cta">
          <Ionicons name="barbell" size={18} color={COLORS.primary} />
          <Text style={styles.plansBtnText}>{user?.is_premium ? "VIEW WORKOUT PLANS" : "UNLOCK PRE-BUILT PLANS"}</Text>
          <Ionicons name="chevron-forward" size={18} color={COLORS.primary} />
        </TouchableOpacity>

        {strength.length > 0 && (
          <View style={styles.card}>
            <View style={styles.rowBetween}>
              <Text style={styles.cardLabel}>STRENGTH — TOP LIFTS</Text>
              <Ionicons name="trophy" size={14} color={COLORS.tracker} />
            </View>
            {strength.slice(0, 5).map((s: any, i: number) => (
              <View key={i} style={styles.strengthRow} testID={`strength-${i}`}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.strengthName}>{s.name}</Text>
                  {s.last_session && (
                    <Text style={styles.strengthLast}>
                      Last: {s.last_session.weight_kg}kg × {s.last_session.reps}
                      {s.suggested_next && <Text style={{ color: COLORS.tracker }}>  →  Try {s.suggested_next.weight_kg}×{s.suggested_next.reps}</Text>}
                    </Text>
                  )}
                </View>
                <View style={styles.oneRm}>
                  <Text style={styles.oneRmVal}>{s.best_1rm_kg}</Text>
                  <Text style={styles.oneRmLbl}>KG 1RM</Text>
                </View>
              </View>
            ))}
          </View>
        )}
      </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.background },
  title: { color: COLORS.text, fontSize: 28, fontWeight: "900", letterSpacing: -0.5, marginBottom: SPACING.md },
  card: { backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border, padding: SPACING.md, marginBottom: SPACING.md },
  cardLabel: { color: COLORS.textMuted, fontSize: 10, letterSpacing: 3, marginBottom: SPACING.sm },
  chart: { height: 110, justifyContent: "flex-end" },
  chartRow: { flexDirection: "row", alignItems: "flex-end", gap: 4, height: 100 },
  bar: { flex: 1, backgroundColor: COLORS.tracker, minHeight: 4 },
  empty: { color: COLORS.textMuted, textAlign: "center", paddingVertical: 20 },
  weightInputRow: { flexDirection: "row", gap: SPACING.sm, marginTop: SPACING.md },
  input: { flex: 1, backgroundColor: COLORS.background, borderWidth: 1, borderColor: COLORS.border, padding: 12, color: COLORS.text },
  smallBtn: { backgroundColor: COLORS.primary, paddingHorizontal: SPACING.lg, justifyContent: "center" },
  smallBtnText: { color: COLORS.primaryText, fontWeight: "900", letterSpacing: 2 },
  rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  macroBar: { flexDirection: "row", overflow: "hidden", marginTop: SPACING.sm, backgroundColor: COLORS.surfaceHighlight },
  legend: { fontSize: 10, letterSpacing: 1, fontWeight: "900" },
  lockMsg: { color: COLORS.textMuted, paddingVertical: SPACING.md, fontSize: 13 },
  bigNum: { color: COLORS.text, fontSize: 36, fontWeight: "900" },
  smallLabel: { color: COLORS.textMuted, fontSize: 12, letterSpacing: 2 },
  glassRow: { flexDirection: "row", gap: 6, flexWrap: "wrap", marginTop: SPACING.sm },
  glass: { padding: 8, borderWidth: 1, borderColor: COLORS.border },
  plansBtn: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", borderWidth: 1, borderColor: COLORS.primary, padding: SPACING.md, gap: SPACING.sm },
  plansBtnText: { color: COLORS.primary, fontWeight: "900", letterSpacing: 2, flex: 1, textAlign: "center" },
  strengthRow: { flexDirection: "row", alignItems: "center", paddingVertical: SPACING.sm, borderTopWidth: 1, borderTopColor: COLORS.border, marginTop: SPACING.sm },
  strengthName: { color: COLORS.text, fontSize: 14, fontWeight: "900", letterSpacing: 0.5 },
  strengthLast: { color: COLORS.textMuted, fontSize: 11, marginTop: 2 },
  oneRm: { alignItems: "flex-end" },
  oneRmVal: { color: COLORS.tracker, fontSize: 22, fontWeight: "900" },
  oneRmLbl: { color: COLORS.textMuted, fontSize: 9, letterSpacing: 1.5 },
});
