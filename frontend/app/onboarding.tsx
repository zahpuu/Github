import React, { useMemo, useState } from "react";
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet, ScrollView,
  KeyboardAvoidingView, Platform, Alert, ActivityIndicator,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { api, formatApiError } from "../src/api";
import { useAuth } from "../src/AuthContext";
import { COLORS, SPACING } from "../src/theme";

type Sex = "male" | "female";
type GoalType = "cut" | "maintain" | "bulk";
type Activity = "sedentary" | "light" | "moderate" | "active" | "very_active";

const ACTIVITY_LABELS: { key: Activity; title: string; desc: string }[] = [
  { key: "sedentary", title: "SEDENTARY", desc: "Desk job, no exercise" },
  { key: "light", title: "LIGHT", desc: "1-3 sessions / week" },
  { key: "moderate", title: "MODERATE", desc: "3-5 sessions / week" },
  { key: "active", title: "ACTIVE", desc: "6-7 sessions / week" },
  { key: "very_active", title: "ATHLETE", desc: "2x/day or physical job" },
];

const GOAL_LABELS: { key: GoalType; title: string; desc: string }[] = [
  { key: "cut", title: "CUT", desc: "Lose fat" },
  { key: "maintain", title: "MAINTAIN", desc: "Hold weight" },
  { key: "bulk", title: "BULK", desc: "Gain muscle" },
];

export default function Onboarding() {
  const router = useRouter();
  const { refresh, user } = useAuth();
  const [sex, setSex] = useState<Sex>("male");
  const [age, setAge] = useState("");
  const [height, setHeight] = useState("");
  const [current, setCurrent] = useState("");
  const [goalType, setGoalType] = useState<GoalType>("cut");
  const [goalWeight, setGoalWeight] = useState("");
  const [weeks, setWeeks] = useState("12");
  const [activity, setActivity] = useState<Activity>("moderate");
  const [saving, setSaving] = useState(false);

  // Live preview of calorie target
  const preview = useMemo(() => {
    const a = parseInt(age, 10);
    const h = parseFloat(height);
    const cw = parseFloat(current);
    const gw = parseFloat(goalWeight) || cw;
    const w = parseInt(weeks, 10) || 12;
    if (!a || !h || !cw) return null;
    const base = 10 * cw + 6.25 * h - 5 * a;
    const bmr = sex === "male" ? base + 5 : base - 161;
    const mult = { sedentary: 1.2, light: 1.375, moderate: 1.55, active: 1.725, very_active: 1.9 }[activity];
    const tdee = bmr * mult;
    let adjust = 0;
    if (goalType !== "maintain" && gw !== cw) {
      const diff = cw - gw;
      adjust = -(diff * 7700) / (w * 7);
      adjust = Math.max(-1000, Math.min(600, adjust));
      if (goalType === "cut" && adjust > 0) adjust = -300;
      if (goalType === "bulk" && adjust < 0) adjust = 300;
    }
    const cal = Math.max(1200, Math.round(tdee + adjust));
    const protein = Math.round(cw * (goalType === "maintain" ? 1.6 : 2.0));
    const fat = Math.round((cal * 0.25) / 9);
    const carbs = Math.max(50, Math.round((cal - protein * 4 - fat * 9) / 4));
    return { cal, protein, carbs, fat, weekly: (adjust * 7) / 7700 };
  }, [sex, age, height, current, goalType, goalWeight, weeks, activity]);

  const submit = async () => {
    const a = parseInt(age, 10);
    const h = parseFloat(height);
    const cw = parseFloat(current);
    const gw = parseFloat(goalWeight);
    const w = parseInt(weeks, 10);
    if (!a || !h || !cw || !gw || !w) {
      Alert.alert("Incomplete", "Fill all fields before continuing.");
      return;
    }
    setSaving(true);
    try {
      await api.post("/profile/onboarding", {
        sex, age: a, height_cm: h, current_weight_kg: cw,
        goal_type: goalType, goal_weight_kg: gw, timeline_weeks: w, activity_level: activity,
      });
      await refresh();
      router.replace("/(tabs)");
    } catch (e) {
      Alert.alert("Error", formatApiError(e));
    } finally { setSaving(false); }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <Text style={styles.welcome}>WELCOME{user?.name ? `, ${user.name.split(" ")[0].toUpperCase()}` : ""}</Text>
          <Text style={styles.sub}>Set your targets. We&apos;ll calculate your perfect calorie + macro split.</Text>

          <Section title="SEX">
            <SegmentedRow
              items={[{ key: "male", label: "MALE" }, { key: "female", label: "FEMALE" }]}
              value={sex}
              onChange={(v) => setSex(v as Sex)}
              testID="sex"
            />
          </Section>

          <Section title="AGE · HEIGHT · WEIGHT">
            <View style={styles.triplet}>
              <NumField testID="age-input" value={age} onChangeText={setAge} placeholder="28" suffix="YRS" flex={1} />
              <NumField testID="height-input" value={height} onChangeText={setHeight} placeholder="180" suffix="CM" flex={1.2} />
              <NumField testID="current-weight-input" value={current} onChangeText={setCurrent} placeholder="80" suffix="KG" flex={1.2} decimal />
            </View>
          </Section>

          <Section title="YOUR GOAL">
            <View style={styles.goalRow}>
              {GOAL_LABELS.map((g) => (
                <TouchableOpacity key={g.key} testID={`goal-${g.key}`}
                  style={[styles.goalCard, goalType === g.key && styles.goalCardActive]}
                  onPress={() => setGoalType(g.key)}>
                  <Text style={[styles.goalTitle, goalType === g.key && styles.goalTitleActive]}>{g.title}</Text>
                  <Text style={[styles.goalDesc, goalType === g.key && styles.goalDescActive]}>{g.desc}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </Section>

          {goalType !== "maintain" && (
            <Section title={goalType === "cut" ? "TARGET WEIGHT & TIMELINE" : "TARGET WEIGHT & TIMELINE"}>
              <View style={styles.triplet}>
                <NumField testID="goal-weight-input" value={goalWeight} onChangeText={setGoalWeight} placeholder="75" suffix="KG" flex={1.2} decimal />
                <NumField testID="weeks-input" value={weeks} onChangeText={setWeeks} placeholder="12" suffix="WEEKS" flex={1.2} />
              </View>
              <Text style={styles.hint}>
                Healthy pace: {goalType === "cut" ? "−0.5 to −1 kg/week" : "+0.25 to +0.5 kg/week"}.
              </Text>
            </Section>
          )}

          <Section title="ACTIVITY LEVEL">
            <View style={{ gap: SPACING.sm }}>
              {ACTIVITY_LABELS.map((a) => (
                <TouchableOpacity key={a.key} testID={`activity-${a.key}`}
                  style={[styles.actRow, activity === a.key && styles.actRowActive]}
                  onPress={() => setActivity(a.key)}>
                  <View style={[styles.radio, activity === a.key && styles.radioActive]} />
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.actTitle, activity === a.key && { color: COLORS.primary }]}>{a.title}</Text>
                    <Text style={styles.actDesc}>{a.desc}</Text>
                  </View>
                </TouchableOpacity>
              ))}
            </View>
          </Section>

          {preview && (
            <View style={styles.previewCard} testID="preview-card">
              <Text style={styles.previewLabel}>YOUR DAILY TARGET</Text>
              <Text style={styles.previewCal}>{preview.cal} <Text style={styles.previewKcal}>KCAL</Text></Text>
              <View style={styles.macroPreview}>
                <MacroPreview label="PROTEIN" value={preview.protein} unit="G" color={COLORS.tracker} />
                <MacroPreview label="CARBS" value={preview.carbs} unit="G" color={COLORS.primary} />
                <MacroPreview label="FAT" value={preview.fat} unit="G" color={COLORS.premium} />
              </View>
              {preview.weekly !== 0 && (
                <Text style={styles.weeklyNote}>
                  Projected: {preview.weekly > 0 ? "+" : ""}{preview.weekly.toFixed(2)} kg/week
                </Text>
              )}
            </View>
          )}

          <TouchableOpacity testID="onboarding-submit" style={styles.cta} onPress={submit} disabled={saving}>
            {saving ? <ActivityIndicator color={COLORS.primaryText} /> : (
              <>
                <Text style={styles.ctaText}>LOCK IN MY TARGETS</Text>
                <Ionicons name="arrow-forward" size={20} color={COLORS.primaryText} />
              </>
            )}
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={{ marginTop: SPACING.lg }}>
      <Text style={styles.sectionLbl}>{title}</Text>
      {children}
    </View>
  );
}

function SegmentedRow({ items, value, onChange, testID }: any) {
  return (
    <View style={styles.seg}>
      {items.map((it: any) => (
        <TouchableOpacity
          key={it.key}
          testID={`${testID}-${it.key}`}
          style={[styles.segBtn, value === it.key && styles.segBtnActive]}
          onPress={() => onChange(it.key)}>
          <Text style={[styles.segText, value === it.key && styles.segTextActive]}>{it.label}</Text>
        </TouchableOpacity>
      ))}
    </View>
  );
}

function NumField({ value, onChangeText, placeholder, suffix, flex, testID, decimal }: any) {
  return (
    <View style={[styles.numField, { flex }]}>
      <TextInput
        testID={testID}
        style={styles.numInput}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={COLORS.textDim}
        keyboardType={decimal ? "decimal-pad" : "number-pad"}
        inputMode={decimal ? "decimal" : "numeric"}
        returnKeyType="done"
      />
      <Text style={styles.numSuffix}>{suffix}</Text>
    </View>
  );
}

function MacroPreview({ label, value, unit, color }: any) {
  return (
    <View style={{ flex: 1 }}>
      <Text style={[styles.macroPreviewLbl, { color }]}>{label}</Text>
      <Text style={styles.macroPreviewVal}>{value}<Text style={styles.macroPreviewUnit}>{unit}</Text></Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.background },
  scroll: { padding: SPACING.md, paddingBottom: SPACING.xxl },
  welcome: { color: COLORS.text, fontSize: 32, fontWeight: "900", letterSpacing: -1, marginTop: SPACING.md },
  sub: { color: COLORS.textMuted, fontSize: 14, marginTop: SPACING.sm, lineHeight: 20 },
  sectionLbl: { color: COLORS.textMuted, fontSize: 10, letterSpacing: 3, marginBottom: SPACING.sm, fontWeight: "900" },
  seg: { flexDirection: "row", gap: SPACING.sm },
  segBtn: { flex: 1, paddingVertical: 14, borderWidth: 1, borderColor: COLORS.border, alignItems: "center" },
  segBtnActive: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
  segText: { color: COLORS.textMuted, letterSpacing: 2, fontWeight: "900", fontSize: 12 },
  segTextActive: { color: COLORS.primaryText },
  triplet: { flexDirection: "row", gap: SPACING.sm },
  numField: { backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border, padding: 12 },
  numInput: { color: COLORS.text, fontSize: 22, fontWeight: "900" },
  numSuffix: { color: COLORS.textMuted, fontSize: 9, letterSpacing: 2, marginTop: 2 },
  goalRow: { flexDirection: "row", gap: SPACING.sm },
  goalCard: { flex: 1, padding: SPACING.md, borderWidth: 1, borderColor: COLORS.border, backgroundColor: COLORS.surface },
  goalCardActive: { borderColor: COLORS.tracker, backgroundColor: COLORS.surfaceHighlight },
  goalTitle: { color: COLORS.text, fontWeight: "900", letterSpacing: 1, fontSize: 14 },
  goalTitleActive: { color: COLORS.tracker },
  goalDesc: { color: COLORS.textMuted, fontSize: 11, marginTop: 4 },
  goalDescActive: { color: COLORS.textMuted },
  hint: { color: COLORS.textMuted, fontSize: 11, marginTop: SPACING.sm, letterSpacing: 0.5 },
  actRow: { flexDirection: "row", alignItems: "center", gap: SPACING.md, padding: SPACING.md, borderWidth: 1, borderColor: COLORS.border, backgroundColor: COLORS.surface },
  actRowActive: { borderColor: COLORS.primary },
  radio: { width: 18, height: 18, borderRadius: 9, borderWidth: 2, borderColor: COLORS.borderStrong },
  radioActive: { borderColor: COLORS.primary, backgroundColor: COLORS.primary },
  actTitle: { color: COLORS.text, fontWeight: "900", letterSpacing: 1, fontSize: 13 },
  actDesc: { color: COLORS.textMuted, fontSize: 11, marginTop: 2 },
  previewCard: { marginTop: SPACING.xl, padding: SPACING.lg, borderWidth: 1, borderColor: COLORS.tracker, backgroundColor: COLORS.surface },
  previewLabel: { color: COLORS.tracker, fontSize: 10, letterSpacing: 3, fontWeight: "900" },
  previewCal: { color: COLORS.text, fontSize: 56, fontWeight: "900", letterSpacing: -2, marginTop: 4 },
  previewKcal: { fontSize: 16, color: COLORS.textMuted, letterSpacing: 2 },
  macroPreview: { flexDirection: "row", gap: SPACING.md, marginTop: SPACING.md },
  macroPreviewLbl: { fontSize: 9, letterSpacing: 2, fontWeight: "900" },
  macroPreviewVal: { color: COLORS.text, fontSize: 22, fontWeight: "900", marginTop: 2 },
  macroPreviewUnit: { color: COLORS.textMuted, fontSize: 11 },
  weeklyNote: { color: COLORS.textMuted, fontSize: 12, marginTop: SPACING.md, letterSpacing: 1 },
  cta: { marginTop: SPACING.xl, backgroundColor: COLORS.primary, paddingVertical: 18, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: SPACING.sm },
  ctaText: { color: COLORS.primaryText, fontWeight: "900", letterSpacing: 2, fontSize: 15 },
});
