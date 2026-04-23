import React, { useState } from "react";
import { View, Text, StyleSheet, TextInput, TouchableOpacity, ScrollView, Alert, KeyboardAvoidingView, Platform, ActivityIndicator } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { api, formatApiError } from "../src/api";
import { COLORS, SPACING } from "../src/theme";

const MEALS = ["breakfast", "lunch", "dinner", "snack"];

export default function FoodNew() {
  const router = useRouter();
  const { meal: mealParam, ai } = useLocalSearchParams<{ meal?: string; ai?: string }>();
  const [meal, setMeal] = useState(mealParam && MEALS.includes(String(mealParam)) ? String(mealParam) : "breakfast");
  const [name, setName] = useState("");
  const [calories, setCalories] = useState("");
  const [protein, setProtein] = useState("");
  const [carbs, setCarbs] = useState("");
  const [fat, setFat] = useState("");
  const [aiQuery, setAiQuery] = useState("");
  const [aiLoading, setAiLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const runAi = async () => {
    if (!aiQuery.trim()) { Alert.alert("Missing", "Describe a food first"); return; }
    setAiLoading(true);
    try {
      const { data } = await api.post("/food/ai-search", { query: aiQuery.trim() });
      setName(data.name);
      setCalories(String(Math.round(data.calories)));
      setProtein(String(Math.round(data.protein_g)));
      setCarbs(String(Math.round(data.carbs_g)));
      setFat(String(Math.round(data.fat_g)));
    } catch (e) { Alert.alert("AI error", formatApiError(e)); }
    finally { setAiLoading(false); }
  };

  const save = async () => {
    if (!name.trim() || !calories) { Alert.alert("Missing", "Name and calories required"); return; }
    setSaving(true);
    try {
      await api.post("/food", {
        name: name.trim(), meal,
        calories: parseFloat(calories) || 0,
        protein_g: parseFloat(protein) || 0,
        carbs_g: parseFloat(carbs) || 0,
        fat_g: parseFloat(fat) || 0,
      });
      router.back();
    } catch (e) { Alert.alert("Error", formatApiError(e)); }
    finally { setSaving(false); }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={{ flex: 1 }}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => router.back()} testID="close-food-new"><Ionicons name="close" size={24} color={COLORS.text} /></TouchableOpacity>
          <Text style={styles.headerTitle}>LOG FOOD</Text>
          <TouchableOpacity onPress={save} disabled={saving} testID="save-food-btn">
            <Text style={{ color: COLORS.primary, fontWeight: "900", letterSpacing: 2 }}>{saving ? "…" : "SAVE"}</Text>
          </TouchableOpacity>
        </View>
        <ScrollView contentContainerStyle={{ padding: SPACING.md }} keyboardShouldPersistTaps="handled">
          {ai === "1" && (
            <View style={styles.aiCard}>
              <Text style={styles.aiLbl}>AI NUTRITION SEARCH</Text>
              <TextInput testID="ai-query" value={aiQuery} onChangeText={setAiQuery} style={styles.input}
                placeholder='e.g. "2 scrambled eggs and toast"' placeholderTextColor={COLORS.textDim} />
              <TouchableOpacity testID="ai-run-btn" style={styles.aiBtn} onPress={runAi} disabled={aiLoading}>
                {aiLoading ? <ActivityIndicator color={COLORS.primaryText} /> :
                  <><Ionicons name="sparkles" size={16} color={COLORS.primaryText} /><Text style={styles.aiBtnText}>ESTIMATE</Text></>}
              </TouchableOpacity>
            </View>
          )}

          <Text style={styles.label}>MEAL</Text>
          <View style={styles.mealRow}>
            {MEALS.map((m) => (
              <TouchableOpacity key={m} testID={`meal-choice-${m}`} style={[styles.mealPill, meal === m && styles.mealPillActive]} onPress={() => setMeal(m)}>
                <Text style={[styles.mealPillText, meal === m && styles.mealPillTextActive]}>{m.toUpperCase()}</Text>
              </TouchableOpacity>
            ))}
          </View>

          <Text style={styles.label}>NAME</Text>
          <TextInput testID="food-name" style={styles.input} placeholder="Chicken & rice" placeholderTextColor={COLORS.textDim} value={name} onChangeText={setName} />

          <Text style={styles.label}>CALORIES</Text>
          <TextInput testID="food-cal" style={styles.input} keyboardType="numeric" placeholder="500" placeholderTextColor={COLORS.textDim} value={calories} onChangeText={setCalories} />

          <View style={{ flexDirection: "row", gap: SPACING.sm }}>
            <View style={{ flex: 1 }}>
              <Text style={styles.label}>PROTEIN (G)</Text>
              <TextInput testID="food-p" style={styles.input} keyboardType="numeric" placeholder="40" placeholderTextColor={COLORS.textDim} value={protein} onChangeText={setProtein} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.label}>CARBS (G)</Text>
              <TextInput testID="food-c" style={styles.input} keyboardType="numeric" placeholder="60" placeholderTextColor={COLORS.textDim} value={carbs} onChangeText={setCarbs} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.label}>FAT (G)</Text>
              <TextInput testID="food-f" style={styles.input} keyboardType="numeric" placeholder="15" placeholderTextColor={COLORS.textDim} value={fat} onChangeText={setFat} />
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.background },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", padding: SPACING.md, borderBottomWidth: 1, borderBottomColor: COLORS.border },
  headerTitle: { color: COLORS.text, fontWeight: "900", letterSpacing: 2 },
  label: { color: COLORS.textMuted, fontSize: 10, letterSpacing: 2, marginBottom: SPACING.xs, marginTop: SPACING.sm },
  input: { backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border, color: COLORS.text, padding: 14 },
  mealRow: { flexDirection: "row", gap: SPACING.sm, marginBottom: SPACING.sm, flexWrap: "wrap" },
  mealPill: { borderWidth: 1, borderColor: COLORS.border, paddingHorizontal: 14, paddingVertical: 8 },
  mealPillActive: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
  mealPillText: { color: COLORS.textMuted, fontSize: 11, letterSpacing: 1, fontWeight: "900" },
  mealPillTextActive: { color: COLORS.primaryText },
  aiCard: { backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.primary, padding: SPACING.md, marginBottom: SPACING.md },
  aiLbl: { color: COLORS.primary, fontSize: 10, letterSpacing: 2, marginBottom: SPACING.sm, fontWeight: "900" },
  aiBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, backgroundColor: COLORS.primary, padding: 14, marginTop: SPACING.sm },
  aiBtnText: { color: COLORS.primaryText, fontWeight: "900", letterSpacing: 2 },
});
