import React, { useEffect, useState } from "react";
import { View, Text, StyleSheet, TouchableOpacity, ImageBackground, Alert, Platform, ScrollView } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useAuth } from "../../src/AuthContext";
import { api, formatApiError } from "../../src/api";
import { COLORS, SPACING } from "../../src/theme";

const TONES = [
  { key: "polite", label: "POLITE", desc: "Encouraging & respectful" },
  { key: "hype",   label: "HYPE",   desc: "Energetic hype coach" },
  { key: "drill",  label: "DRILL",  desc: "No-excuses drill sergeant" },
];

const BODY_PARTS = [
  "lower_back", "knee", "shoulder", "elbow", "wrist", "neck", "ankle", "hip", "chest",
];

export default function Profile() {
  const { user, logout, refresh } = useAuth();
  const router = useRouter();
  const [tone, setTone] = useState<string>(user?.coach_tone || "hype");
  const [injuries, setInjuries] = useState<string[]>(user?.injuries || []);

  useEffect(() => {
    if (user?.coach_tone) setTone(user.coach_tone);
    if (user?.injuries) setInjuries(user.injuries);
  }, [user]);

  const doLogout = async () => { await logout(); router.replace("/(auth)/login"); };

  const handleLogout = () => {
    if (Platform.OS === "web") {
      if (typeof window !== "undefined" && window.confirm("Log out of LMSDN?")) doLogout();
      return;
    }
    Alert.alert("Log out", "Are you sure?", [
      { text: "Cancel", style: "cancel" },
      { text: "Log out", style: "destructive", onPress: doLogout },
    ]);
  };

  const saveTone = async (t: string) => {
    setTone(t);
    try { await api.post("/profile/coach-tone", { tone: t }); await refresh(); }
    catch (e) { Alert.alert("Error", formatApiError(e)); }
  };

  const toggleInjury = async (part: string) => {
    const next = injuries.includes(part) ? injuries.filter(p => p !== part) : [...injuries, part];
    setInjuries(next);
    try { await api.post("/profile/injuries", { body_parts: next }); await refresh(); }
    catch (e) { Alert.alert("Error", formatApiError(e)); }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={{ paddingBottom: SPACING.xxl }}>
        <ImageBackground
          source={{ uri: "https://static.prod-images.emergentagent.com/jobs/85ebc406-b269-4b09-afa8-172e065219c2/images/7b6d9d9b470600f5b3188be89dea3e274f38bfc008d3365cd42c34333bd66594.png" }}
          style={styles.hero}
        >
          <View style={styles.heroOverlay} />
          <View style={styles.heroContent}>
            <View style={styles.avatar}>
              <Text style={styles.avatarText}>{(user?.name?.[0] || "A").toUpperCase()}</Text>
            </View>
            <Text style={styles.name}>{(user?.name || "").toUpperCase()}</Text>
            <Text style={styles.email}>{user?.email}</Text>
            <View style={styles.freePill}>
              <Text style={styles.freePillText}>ALL FEATURES UNLOCKED</Text>
            </View>
          </View>
        </ImageBackground>

        <View style={{ padding: SPACING.md }}>
          <Text style={styles.sectionLbl}>COACH VOICE</Text>
          <View style={styles.toneRow}>
            {TONES.map(t => (
              <TouchableOpacity key={t.key} testID={`tone-${t.key}`}
                style={[styles.toneCard, tone === t.key && styles.toneCardActive]}
                onPress={() => saveTone(t.key)}>
                <Text style={[styles.toneLabel, tone === t.key && styles.toneLabelActive]}>{t.label}</Text>
                <Text style={styles.toneDesc}>{t.desc}</Text>
              </TouchableOpacity>
            ))}
          </View>

          <Text style={[styles.sectionLbl, { marginTop: SPACING.lg }]}>INJURY MODE</Text>
          <Text style={styles.sectionHint}>Select injured areas — future plans will avoid these.</Text>
          <View style={styles.chipsRow}>
            {BODY_PARTS.map(p => (
              <TouchableOpacity key={p} testID={`injury-${p}`}
                style={[styles.chip, injuries.includes(p) && styles.chipActive]}
                onPress={() => toggleInjury(p)}>
                <Text style={[styles.chipText, injuries.includes(p) && { color: "#FFFFFF" }]}>
                  {p.replace("_"," ").toUpperCase()}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          <View style={{ marginTop: SPACING.lg }}>
            <Row icon="sparkles" label="Weekly Recap" onPress={() => router.push("/wrap-up")} testID="row-wrap" />
            <Row icon="barbell-outline" label="My Workouts" onPress={() => router.push("/(tabs)/workouts")} testID="row-workouts" />
            <Row icon="nutrition-outline" label="My Food Diary" onPress={() => router.push("/(tabs)/food")} testID="row-food" />
            <Row icon="trending-up" label="Progress" onPress={() => router.push("/(tabs)/progress")} testID="row-progress" feather />
            <Row icon="log-out-outline" label="Log Out" onPress={handleLogout} testID="logout-btn" danger />
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function Row({ icon, label, onPress, testID, danger, feather }: any) {
  const IconComp = feather ? require("@expo/vector-icons").Feather : Ionicons;
  return (
    <TouchableOpacity testID={testID} style={styles.row} onPress={onPress}>
      <IconComp name={icon} size={20} color={danger ? COLORS.error : COLORS.primary} />
      <Text style={[styles.rowText, danger && { color: COLORS.error }]}>{label}</Text>
      <Ionicons name="chevron-forward" size={18} color={COLORS.textMuted} />
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.background },
  hero: { height: 240 },
  heroOverlay: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(9,9,11,0.7)" },
  heroContent: { flex: 1, alignItems: "center", justifyContent: "center", padding: SPACING.md },
  avatar: { width: 72, height: 72, backgroundColor: COLORS.primary, alignItems: "center", justifyContent: "center" },
  avatarText: { color: COLORS.primaryText, fontSize: 32, fontWeight: "900" },
  name: { color: COLORS.text, fontSize: 22, fontWeight: "900", letterSpacing: -0.5, marginTop: SPACING.sm },
  email: { color: COLORS.textMuted, fontSize: 13, marginTop: 2 },
  freePill: { backgroundColor: COLORS.tracker, paddingHorizontal: 12, paddingVertical: 6, marginTop: SPACING.sm },
  freePillText: { color: "#FFFFFF", fontSize: 10, fontWeight: "900", letterSpacing: 2 },
  sectionLbl: { color: COLORS.textMuted, fontSize: 10, letterSpacing: 3, marginBottom: SPACING.sm, fontWeight: "900" },
  sectionHint: { color: COLORS.textMuted, fontSize: 11, marginBottom: SPACING.sm },
  toneRow: { flexDirection: "row", gap: SPACING.sm },
  toneCard: { flex: 1, padding: SPACING.sm, borderWidth: 1, borderColor: COLORS.border, backgroundColor: COLORS.surface },
  toneCardActive: { borderColor: COLORS.primary },
  toneLabel: { color: COLORS.text, fontWeight: "900", letterSpacing: 1, fontSize: 12 },
  toneLabelActive: { color: COLORS.primary },
  toneDesc: { color: COLORS.textMuted, fontSize: 10, marginTop: 4 },
  chipsRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { paddingHorizontal: 12, paddingVertical: 8, borderWidth: 1, borderColor: COLORS.border, backgroundColor: COLORS.surface },
  chipActive: { backgroundColor: COLORS.tracker, borderColor: COLORS.tracker },
  chipText: { color: COLORS.textMuted, fontSize: 11, fontWeight: "900", letterSpacing: 1 },
  row: { flexDirection: "row", alignItems: "center", gap: SPACING.md, backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border, padding: SPACING.md, marginBottom: SPACING.sm },
  rowText: { flex: 1, color: COLORS.text, fontSize: 15, fontWeight: "700" },
});
