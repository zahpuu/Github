import React, { useState, useEffect, useRef } from "react";
import { View, Text, StyleSheet, TextInput, TouchableOpacity, ScrollView, Alert, KeyboardAvoidingView, Platform } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { api, formatApiError } from "../src/api";
import { COLORS, SPACING } from "../src/theme";

type SetRow = { reps: string; weight: string };
type Exercise = { name: string; sets: SetRow[]; suggestion?: any };

export default function WorkoutNew() {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [rpe, setRpe] = useState<number | null>(null);
  const [exercises, setExercises] = useState<Exercise[]>([{ name: "", sets: [{ reps: "", weight: "" }] }]);
  const [saving, setSaving] = useState(false);

  const updateExName = (i: number, v: string) => {
    setExercises((x) => x.map((e, idx) => idx === i ? { ...e, name: v, suggestion: undefined } : e));
  };

  const fetchSuggestion = async (i: number, name: string) => {
    if (!name.trim()) return;
    try {
      const { data } = await api.get(`/exercises/suggest?name=${encodeURIComponent(name.trim())}`);
      if (data?.match) {
        setExercises((x) => x.map((e, idx) => idx === i ? { ...e, suggestion: data.match } : e));
      }
    } catch { /* ignore */ }
  };

  const applySuggestion = (i: number) => {
    const ex = exercises[i];
    const s = ex.suggestion?.suggested_next;
    if (!s) return;
    setExercises((x) => x.map((e, idx) => idx === i ? {
      ...e,
      sets: e.sets.map((row, ri) => ri === 0
        ? { reps: String(s.reps), weight: String(s.weight_kg) }
        : row),
    } : e));
  };

  const addSet = (i: number) => setExercises((x) => x.map((e, idx) => idx === i ? { ...e, sets: [...e.sets, { reps: "", weight: "" }] } : e));
  const updateSet = (ei: number, si: number, key: "reps" | "weight", v: string) =>
    setExercises((x) => x.map((e, i) => i === ei ? { ...e, sets: e.sets.map((s, j) => j === si ? { ...s, [key]: v } : s) } : e));
  const addExercise = () => setExercises((x) => [...x, { name: "", sets: [{ reps: "", weight: "" }] }]);

  const save = async () => {
    if (!title.trim()) { Alert.alert("Missing", "Enter a workout title"); return; }
    const payload = {
      title: title.trim(),
      notes: "",
      rpe: rpe,
      exercises: exercises.filter(e => e.name.trim()).map(e => ({
        name: e.name.trim(),
        sets: e.sets.filter(s => s.reps && s.weight).map(s => ({ reps: parseInt(s.reps, 10) || 0, weight: parseFloat(s.weight) || 0 })),
      })),
    };
    if (payload.exercises.length === 0) { Alert.alert("Missing", "Add at least one exercise with sets"); return; }
    setSaving(true);
    try {
      const { data } = await api.post("/workouts", payload);
      if (data.new_prs && data.new_prs.length > 0) {
        const pr = data.new_prs[0];
        Alert.alert("🔥 NEW PR", `${pr.exercise}: 1RM ${pr.new_1rm_kg}kg (+${pr.gain_kg}kg from ${pr.prev_1rm_kg}kg)`, [
          { text: "LET'S GO", onPress: () => router.back() },
        ]);
      } else { router.back(); }
    }
    catch (e) { Alert.alert("Error", formatApiError(e)); }
    finally { setSaving(false); }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={{ flex: 1 }}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => router.back()} testID="close-workout-new"><Ionicons name="close" size={24} color={COLORS.text} /></TouchableOpacity>
          <Text style={styles.headerTitle}>NEW WORKOUT</Text>
          <TouchableOpacity onPress={save} disabled={saving} testID="save-workout-btn">
            <Text style={{ color: COLORS.primary, fontWeight: "900", letterSpacing: 2 }}>{saving ? "…" : "SAVE"}</Text>
          </TouchableOpacity>
        </View>
        <ScrollView contentContainerStyle={{ padding: SPACING.md, paddingBottom: 60 }} keyboardShouldPersistTaps="handled">
          <Text style={styles.label}>TITLE</Text>
          <TextInput testID="workout-title" style={styles.input} placeholder="Push Day" placeholderTextColor={COLORS.textDim} value={title} onChangeText={setTitle} />

          {exercises.map((ex, i) => (
            <View key={i} style={styles.exCard}>
              <TextInput
                testID={`exercise-name-${i}`}
                style={styles.exInput}
                placeholder={`Exercise ${i + 1} name`}
                placeholderTextColor={COLORS.textDim}
                value={ex.name}
                onChangeText={(v) => updateExName(i, v)}
                onBlur={() => fetchSuggestion(i, ex.name)}
              />
              {ex.suggestion && ex.suggestion.suggested_next && (
                <TouchableOpacity testID={`suggest-apply-${i}`} style={styles.suggestBox} onPress={() => applySuggestion(i)}>
                  <Ionicons name="trending-up" size={14} color={COLORS.tracker} />
                  <Text style={styles.suggestText}>
                    Last: <Text style={{ color: COLORS.text }}>{ex.suggestion.last_session.weight_kg}kg × {ex.suggestion.last_session.reps}</Text>
                    {"  "}· 1RM <Text style={{ color: COLORS.text }}>{ex.suggestion.best_1rm_kg}kg</Text>
                  </Text>
                  <View style={styles.applyBtn}>
                    <Text style={styles.applyBtnText}>TRY {ex.suggestion.suggested_next.weight_kg}×{ex.suggestion.suggested_next.reps}</Text>
                  </View>
                </TouchableOpacity>
              )}
              {ex.sets.map((s, si) => (
                <View key={si} style={styles.setRow}>
                  <Text style={styles.setLbl}>SET {si + 1}</Text>
                  <TextInput testID={`ex-${i}-set-${si}-reps`} style={styles.setIn} placeholder="Reps" placeholderTextColor={COLORS.textDim}
                    keyboardType="numeric" value={s.reps} onChangeText={(v) => updateSet(i, si, "reps", v)} />
                  <TextInput testID={`ex-${i}-set-${si}-weight`} style={styles.setIn} placeholder="kg" placeholderTextColor={COLORS.textDim}
                    keyboardType={Platform.OS === "ios" ? "decimal-pad" : "numeric"}
                    inputMode="decimal"
                    value={s.weight} onChangeText={(v) => updateSet(i, si, "weight", v)} />
                </View>
              ))}
              <TouchableOpacity testID={`add-set-${i}`} onPress={() => addSet(i)} style={styles.addSetBtn}>
                <Ionicons name="add" size={16} color={COLORS.primary} />
                <Text style={{ color: COLORS.primary, fontWeight: "900", letterSpacing: 2, fontSize: 12 }}>ADD SET</Text>
              </TouchableOpacity>
            </View>
          ))}

          <TouchableOpacity testID="add-exercise-btn" onPress={addExercise} style={styles.addExBtn}>
            <Ionicons name="add" size={18} color={COLORS.primaryText} />
            <Text style={{ color: COLORS.primaryText, fontWeight: "900", letterSpacing: 2 }}>ADD EXERCISE</Text>
          </TouchableOpacity>

          <Text style={[styles.label, { marginTop: SPACING.lg }]}>RPE — HOW HARD WAS IT? (1-10)</Text>
          <View style={styles.rpeRow}>
            {[1,2,3,4,5,6,7,8,9,10].map((v) => (
              <TouchableOpacity key={v} testID={`rpe-${v}`}
                style={[styles.rpeCell, rpe === v && styles.rpeCellActive, v >= 8 && rpe === v && { backgroundColor: COLORS.tracker }]}
                onPress={() => setRpe(v)}>
                <Text style={[styles.rpeText, rpe === v && { color: COLORS.primaryText }]}>{v}</Text>
              </TouchableOpacity>
            ))}
          </View>
          <Text style={styles.rpeHint}>
            {rpe === null ? "Optional — powers deload & refeed suggestions" :
              rpe <= 5 ? "Easy session" :
              rpe <= 7 ? "Challenging but solid" :
              rpe <= 9 ? "Brutal — near max effort" : "Everything you had"}
          </Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.background },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", padding: SPACING.md, borderBottomWidth: 1, borderBottomColor: COLORS.border },
  headerTitle: { color: COLORS.text, fontWeight: "900", letterSpacing: 2 },
  label: { color: COLORS.textMuted, fontSize: 10, letterSpacing: 2, marginBottom: SPACING.xs },
  input: { backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border, color: COLORS.text, padding: 14, marginBottom: SPACING.md },
  exCard: { backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border, padding: SPACING.md, marginBottom: SPACING.md },
  exInput: { color: COLORS.text, fontSize: 16, fontWeight: "900", borderBottomWidth: 1, borderBottomColor: COLORS.border, paddingBottom: 8, marginBottom: SPACING.sm },
  suggestBox: { flexDirection: "row", alignItems: "center", gap: 6, padding: 10, marginBottom: SPACING.sm, borderWidth: 1, borderColor: COLORS.tracker, backgroundColor: COLORS.surfaceHighlight },
  suggestText: { color: COLORS.textMuted, fontSize: 11, flex: 1 },
  applyBtn: { backgroundColor: COLORS.tracker, paddingHorizontal: 10, paddingVertical: 6 },
  applyBtnText: { color: "#FFFFFF", fontWeight: "900", letterSpacing: 1, fontSize: 10 },
  setRow: { flexDirection: "row", alignItems: "center", gap: SPACING.sm, marginVertical: 4 },
  setLbl: { color: COLORS.textMuted, fontSize: 10, letterSpacing: 1, width: 48 },
  setIn: { flex: 1, backgroundColor: COLORS.background, borderWidth: 1, borderColor: COLORS.border, color: COLORS.text, padding: 10 },
  addSetBtn: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: SPACING.sm },
  addExBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: SPACING.sm, backgroundColor: COLORS.primary, padding: SPACING.md, marginTop: SPACING.sm },
  rpeRow: { flexDirection: "row", gap: 4, flexWrap: "wrap" },
  rpeCell: { flex: 1, minWidth: 28, paddingVertical: 12, borderWidth: 1, borderColor: COLORS.border, alignItems: "center", backgroundColor: COLORS.surface },
  rpeCellActive: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
  rpeText: { color: COLORS.textMuted, fontWeight: "900", fontSize: 13 },
  rpeHint: { color: COLORS.textMuted, fontSize: 11, marginTop: SPACING.sm, letterSpacing: 0.5 },
});
