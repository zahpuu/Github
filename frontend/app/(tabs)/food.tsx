import React, { useCallback, useState } from "react";
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Alert, Modal, ActivityIndicator } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { api, formatApiError } from "../../src/api";
import { useAuth } from "../../src/AuthContext";
import { COLORS, SPACING } from "../../src/theme";

const MEALS = ["breakfast", "lunch", "dinner", "snack"];

export default function Food() {
  const router = useRouter();
  const { user } = useAuth();
  const [items, setItems] = useState<any[]>([]);
  const [totals, setTotals] = useState<any>({ calories: 0, protein_g: 0, carbs_g: 0, fat_g: 0 });
  const [activeMeal, setActiveMeal] = useState("breakfast");
  const [planOpen, setPlanOpen] = useState(false);
  const [planLoading, setPlanLoading] = useState(false);
  const [planData, setPlanData] = useState<any>(null);

  const load = useCallback(async () => {
    try { const r = await api.get("/food"); setItems(r.data.items); setTotals(r.data.totals); } catch { /* ignore */ }
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const del = async (id: string) => {
    try { await api.delete(`/food/${id}`); load(); } catch (e: any) { Alert.alert("Error", e.message); }
  };

  const openPlanDinner = async () => {
    if (!user?.is_premium) { router.push("/premium"); return; }
    setPlanOpen(true); setPlanLoading(true); setPlanData(null);
    try {
      const { data } = await api.post("/food/plan-meal", { meal: activeMeal });
      setPlanData(data);
    } catch (e) {
      Alert.alert("AI error", formatApiError(e));
      setPlanOpen(false);
    } finally { setPlanLoading(false); }
  };

  const logPlanned = async (opt: any) => {
    try {
      await api.post("/food", {
        name: opt.name, meal: activeMeal,
        calories: opt.calories, protein_g: opt.protein_g,
        carbs_g: opt.carbs_g, fat_g: opt.fat_g,
      });
      setPlanOpen(false);
      load();
    } catch (e) { Alert.alert("Error", formatApiError(e)); }
  };

  const mealItems = items.filter((i) => i.meal === activeMeal);

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <Text style={styles.title}>FOOD DIARY</Text>
        <Text style={styles.subtitle}>{Math.round(totals.calories)} KCAL TODAY</Text>
      </View>

      {user?.is_premium ? (
        <View style={styles.aiRow}>
          <TouchableOpacity testID="ai-food-search-btn" style={[styles.aiBtn, { flex: 1 }]} onPress={() => router.push({ pathname: "/food-new", params: { ai: "1", meal: activeMeal } })}>
            <Ionicons name="sparkles" size={16} color={COLORS.primaryText} />
            <Text style={styles.aiBtnText}>AI SEARCH</Text>
          </TouchableOpacity>
          <TouchableOpacity testID="plan-dinner-btn" style={[styles.autopilotBtn, { flex: 1 }]} onPress={openPlanDinner}>
            <Ionicons name="compass" size={16} color="#FFFFFF" />
            <Text style={styles.autopilotBtnText}>AUTOPILOT</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <TouchableOpacity testID="food-ai-lock" style={styles.lockAi} onPress={() => router.push("/premium")}>
          <Ionicons name="lock-closed" size={14} color={COLORS.premium} />
          <Text style={styles.lockAiText}>AI FOOD SEARCH — ELITE</Text>
        </TouchableOpacity>
      )}

      <View style={styles.mealTabs}>
        {MEALS.map((m) => (
          <TouchableOpacity key={m} testID={`meal-tab-${m}`} style={[styles.mealTab, activeMeal === m && styles.mealTabActive]} onPress={() => setActiveMeal(m)}>
            <Text style={[styles.mealTabText, activeMeal === m && styles.mealTabTextActive]}>{m.toUpperCase()}</Text>
          </TouchableOpacity>
        ))}
      </View>

      <ScrollView contentContainerStyle={{ padding: SPACING.md, paddingBottom: 120 }}>
        {mealItems.length === 0 && <Text style={styles.empty}>No {activeMeal} logged.</Text>}
        {mealItems.map((i) => (
          <View key={i.id} style={styles.card}>
            <View style={{ flex: 1 }}>
              <Text style={styles.fName}>{i.name}</Text>
              <Text style={styles.fMacros}>{Math.round(i.calories)} kcal • P {Math.round(i.protein_g)}g • C {Math.round(i.carbs_g)}g • F {Math.round(i.fat_g)}g</Text>
            </View>
            <TouchableOpacity onPress={() => del(i.id)} testID={`delete-food-${i.id}`}>
              <Ionicons name="trash-outline" size={18} color={COLORS.textMuted} />
            </TouchableOpacity>
          </View>
        ))}
      </ScrollView>

      <TouchableOpacity testID="add-food-fab" style={styles.fab} onPress={() => router.push({ pathname: "/food-new", params: { meal: activeMeal } })}>
        <Ionicons name="add" size={28} color={COLORS.primaryText} />
      </TouchableOpacity>

      <Modal visible={planOpen} animationType="slide" transparent onRequestClose={() => setPlanOpen(false)}>
        <View style={styles.modalBg}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <View>
                <Text style={styles.modalTitle}>MACRO AUTOPILOT</Text>
                <Text style={styles.modalSub}>3 {activeMeal} options for your remaining macros</Text>
              </View>
              <TouchableOpacity testID="plan-close" onPress={() => setPlanOpen(false)}>
                <Ionicons name="close" size={26} color={COLORS.text} />
              </TouchableOpacity>
            </View>
            {planLoading && (
              <View style={{ padding: SPACING.xl, alignItems: "center" }}>
                <ActivityIndicator color={COLORS.primary} size="large" />
                <Text style={{ color: COLORS.textMuted, marginTop: SPACING.sm, letterSpacing: 1 }}>CRUNCHING MACROS…</Text>
              </View>
            )}
            {planData && (
              <ScrollView contentContainerStyle={{ padding: SPACING.md, paddingBottom: 60 }}>
                <View style={styles.remainingBox}>
                  <Text style={styles.remainingLbl}>REMAINING TODAY</Text>
                  <Text style={styles.remainingVal}>
                    {planData.remaining.calories} KCAL · P{planData.remaining.protein_g} · C{planData.remaining.carbs_g} · F{planData.remaining.fat_g}
                  </Text>
                </View>
                {(planData.options || []).map((opt: any, idx: number) => (
                  <View key={idx} style={styles.planCard} testID={`plan-option-${idx}`}>
                    <Text style={styles.planName}>{opt.name}</Text>
                    <Text style={styles.planDesc}>{opt.description}</Text>
                    <Text style={styles.planMacros}>
                      {Math.round(opt.calories)} kcal · P {Math.round(opt.protein_g)}g · C {Math.round(opt.carbs_g)}g · F {Math.round(opt.fat_g)}g
                    </Text>
                    {opt.ingredients && opt.ingredients.map((ing: any, i: number) => (
                      <Text key={i} style={styles.planIng}>• {ing.item} — {ing.grams}g</Text>
                    ))}
                    <TouchableOpacity testID={`plan-log-${idx}`} style={styles.planLogBtn} onPress={() => logPlanned(opt)}>
                      <Text style={styles.planLogBtnText}>LOG THIS</Text>
                      <Ionicons name="checkmark" size={16} color={COLORS.primaryText} />
                    </TouchableOpacity>
                  </View>
                ))}
              </ScrollView>
            )}
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.background },
  header: { padding: SPACING.md, borderBottomWidth: 1, borderBottomColor: COLORS.border },
  title: { color: COLORS.text, fontSize: 28, fontWeight: "900", letterSpacing: -0.5 },
  subtitle: { color: COLORS.textMuted, fontSize: 11, letterSpacing: 2, marginTop: 4 },
  aiBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, backgroundColor: COLORS.primary, paddingVertical: 14 },
  aiBtnText: { color: COLORS.primaryText, fontWeight: "900", letterSpacing: 2, fontSize: 12 },
  aiRow: { flexDirection: "row", gap: SPACING.sm, margin: SPACING.md },
  autopilotBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, backgroundColor: COLORS.tracker, paddingVertical: 14 },
  autopilotBtnText: { color: "#FFFFFF", fontWeight: "900", letterSpacing: 2, fontSize: 12 },
  modalBg: { flex: 1, backgroundColor: "rgba(0,0,0,0.7)", justifyContent: "flex-end" },
  modalSheet: { backgroundColor: COLORS.background, maxHeight: "90%", borderTopWidth: 2, borderTopColor: COLORS.tracker },
  modalHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", padding: SPACING.md, borderBottomWidth: 1, borderBottomColor: COLORS.border },
  modalTitle: { color: COLORS.text, fontWeight: "900", letterSpacing: 2 },
  modalSub: { color: COLORS.textMuted, fontSize: 11, marginTop: 2 },
  remainingBox: { backgroundColor: COLORS.surface, padding: SPACING.md, borderWidth: 1, borderColor: COLORS.tracker, marginBottom: SPACING.md },
  remainingLbl: { color: COLORS.tracker, fontSize: 10, letterSpacing: 2, fontWeight: "900" },
  remainingVal: { color: COLORS.text, fontSize: 14, fontWeight: "900", marginTop: 4 },
  planCard: { backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border, padding: SPACING.md, marginBottom: SPACING.md },
  planName: { color: COLORS.text, fontSize: 17, fontWeight: "900", letterSpacing: 0.5 },
  planDesc: { color: COLORS.textMuted, fontSize: 12, marginTop: 4, lineHeight: 17 },
  planMacros: { color: COLORS.primary, fontSize: 12, fontWeight: "900", marginTop: SPACING.sm, letterSpacing: 0.5 },
  planIng: { color: COLORS.textMuted, fontSize: 12, marginTop: 2 },
  planLogBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, backgroundColor: COLORS.primary, paddingVertical: 12, marginTop: SPACING.md },
  planLogBtnText: { color: COLORS.primaryText, fontWeight: "900", letterSpacing: 2, fontSize: 12 },
  lockAi: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, borderWidth: 1, borderColor: COLORS.premium, margin: SPACING.md, paddingVertical: 14 },
  lockAiText: { color: COLORS.premium, fontWeight: "900", letterSpacing: 2, fontSize: 12 },
  mealTabs: { flexDirection: "row", paddingHorizontal: SPACING.md, gap: SPACING.sm },
  mealTab: { flex: 1, paddingVertical: 10, borderWidth: 1, borderColor: COLORS.border, alignItems: "center" },
  mealTabActive: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
  mealTabText: { color: COLORS.textMuted, fontSize: 10, letterSpacing: 1, fontWeight: "900" },
  mealTabTextActive: { color: COLORS.primaryText },
  card: { flexDirection: "row", alignItems: "center", backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border, padding: SPACING.md, marginBottom: SPACING.sm },
  fName: { color: COLORS.text, fontSize: 15, fontWeight: "700" },
  fMacros: { color: COLORS.textMuted, fontSize: 11, marginTop: 2 },
  empty: { color: COLORS.textMuted, textAlign: "center", padding: SPACING.xl },
  fab: { position: "absolute", right: SPACING.md, bottom: SPACING.lg, backgroundColor: COLORS.primary, width: 56, height: 56, alignItems: "center", justifyContent: "center" },
});
