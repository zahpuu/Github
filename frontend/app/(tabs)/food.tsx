import React, { useCallback, useState } from "react";
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Alert } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { api } from "../../src/api";
import { useAuth } from "../../src/AuthContext";
import { COLORS, SPACING } from "../../src/theme";

const MEALS = ["breakfast", "lunch", "dinner", "snack"];

export default function Food() {
  const router = useRouter();
  const { user } = useAuth();
  const [items, setItems] = useState<any[]>([]);
  const [totals, setTotals] = useState<any>({ calories: 0, protein_g: 0, carbs_g: 0, fat_g: 0 });
  const [activeMeal, setActiveMeal] = useState("breakfast");

  const load = useCallback(async () => {
    try { const r = await api.get("/food"); setItems(r.data.items); setTotals(r.data.totals); } catch { /* ignore */ }
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const del = async (id: string) => {
    try { await api.delete(`/food/${id}`); load(); } catch (e: any) { Alert.alert("Error", e.message); }
  };

  const mealItems = items.filter((i) => i.meal === activeMeal);

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <Text style={styles.title}>FOOD DIARY</Text>
        <Text style={styles.subtitle}>{Math.round(totals.calories)} KCAL TODAY</Text>
      </View>

      {user?.is_premium ? (
        <TouchableOpacity testID="ai-food-search-btn" style={styles.aiBtn} onPress={() => router.push({ pathname: "/food-new", params: { ai: "1", meal: activeMeal } })}>
          <Ionicons name="sparkles" size={16} color={COLORS.primaryText} />
          <Text style={styles.aiBtnText}>AI FOOD SEARCH</Text>
        </TouchableOpacity>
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
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.background },
  header: { padding: SPACING.md, borderBottomWidth: 1, borderBottomColor: COLORS.border },
  title: { color: COLORS.text, fontSize: 28, fontWeight: "900", letterSpacing: -0.5 },
  subtitle: { color: COLORS.textMuted, fontSize: 11, letterSpacing: 2, marginTop: 4 },
  aiBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, backgroundColor: COLORS.primary, margin: SPACING.md, paddingVertical: 14 },
  aiBtnText: { color: COLORS.primaryText, fontWeight: "900", letterSpacing: 2 },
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
