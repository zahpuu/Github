import React, { useState } from "react";
import { View, Text, StyleSheet, TextInput, TouchableOpacity, ScrollView, Alert, KeyboardAvoidingView, Platform } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { api, formatApiError } from "../src/api";
import { COLORS, SPACING } from "../src/theme";

type SetRow = { reps: string; weight: string };
type Exercise = { name: string; sets: SetRow[] };

export default function WorkoutNew() {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [exercises, setExercises] = useState<Exercise[]>([{ name: "", sets: [{ reps: "", weight: "" }] }]);
  const [saving, setSaving] = useState(false);

  const updateExName = (i: number, v: string) => setExercises((x) => x.map((e, idx) => idx === i ? { ...e, name: v } : e));
  const addSet = (i: number) => setExercises((x) => x.map((e, idx) => idx === i ? { ...e, sets: [...e.sets, { reps: "", weight: "" }] } : e));
  const updateSet = (ei: number, si: number, key: "reps" | "weight", v: string) =>
    setExercises((x) => x.map((e, i) => i === ei ? { ...e, sets: e.sets.map((s, j) => j === si ? { ...s, [key]: v } : s) } : e));
  const addExercise = () => setExercises((x) => [...x, { name: "", sets: [{ reps: "", weight: "" }] }]);

  const save = async () => {
    if (!title.trim()) { Alert.alert("Missing", "Enter a workout title"); return; }
    const payload = {
      title: title.trim(),
      notes: "",
      exercises: exercises.filter(e => e.name.trim()).map(e => ({
        name: e.name.trim(),
        sets: e.sets.filter(s => s.reps && s.weight).map(s => ({ reps: parseInt(s.reps, 10) || 0, weight: parseFloat(s.weight) || 0 })),
      })),
    };
    if (payload.exercises.length === 0) { Alert.alert("Missing", "Add at least one exercise with sets"); return; }
    setSaving(true);
    try { await api.post("/workouts", payload); router.back(); }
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
        <ScrollView contentContainerStyle={{ padding: SPACING.md }} keyboardShouldPersistTaps="handled">
          <Text style={styles.label}>TITLE</Text>
          <TextInput testID="workout-title" style={styles.input} placeholder="Push Day" placeholderTextColor={COLORS.textDim} value={title} onChangeText={setTitle} />

          {exercises.map((ex, i) => (
            <View key={i} style={styles.exCard}>
              <TextInput testID={`exercise-name-${i}`} style={styles.exInput} placeholder={`Exercise ${i + 1} name`} placeholderTextColor={COLORS.textDim}
                value={ex.name} onChangeText={(v) => updateExName(i, v)} />
              {ex.sets.map((s, si) => (
                <View key={si} style={styles.setRow}>
                  <Text style={styles.setLbl}>SET {si + 1}</Text>
                  <TextInput testID={`ex-${i}-set-${si}-reps`} style={styles.setIn} placeholder="Reps" placeholderTextColor={COLORS.textDim}
                    keyboardType="numeric" value={s.reps} onChangeText={(v) => updateSet(i, si, "reps", v)} />
                  <TextInput testID={`ex-${i}-set-${si}-weight`} style={styles.setIn} placeholder="kg" placeholderTextColor={COLORS.textDim}
                    keyboardType="decimal-pad" value={s.weight} onChangeText={(v) => updateSet(i, si, "weight", v)} />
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
  setRow: { flexDirection: "row", alignItems: "center", gap: SPACING.sm, marginVertical: 4 },
  setLbl: { color: COLORS.textMuted, fontSize: 10, letterSpacing: 1, width: 48 },
  setIn: { flex: 1, backgroundColor: COLORS.background, borderWidth: 1, borderColor: COLORS.border, color: COLORS.text, padding: 10 },
  addSetBtn: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: SPACING.sm },
  addExBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: SPACING.sm, backgroundColor: COLORS.primary, padding: SPACING.md, marginTop: SPACING.sm },
});
