import React, { useEffect, useState } from "react";
import { View, Text, StyleSheet, ScrollView, TouchableOpacity } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { api } from "../src/api";
import { COLORS, SPACING } from "../src/theme";

export default function Plans() {
  const router = useRouter();
  const [items, setItems] = useState<any[]>([]);

  useEffect(() => {
    (async () => {
      try { const r = await api.get("/plans"); setItems(r.data.items); }
      catch { router.replace("/premium"); }
    })();
  }, [router]);

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} testID="close-plans"><Ionicons name="arrow-back" size={24} color={COLORS.text} /></TouchableOpacity>
        <Text style={styles.title}>WORKOUT PLANS</Text>
        <View style={{ width: 24 }} />
      </View>
      <ScrollView contentContainerStyle={{ padding: SPACING.md }}>
        {items.map((p) => (
          <View key={p.id} style={styles.card}>
            <Text style={styles.lvl}>{p.level.toUpperCase()} · {p.duration_min} MIN</Text>
            <Text style={styles.pTitle}>{p.title}</Text>
            {p.exercises.map((e: any, i: number) => (
              <Text key={i} style={styles.ex}>• {e.name} — {e.sets}×{e.reps}</Text>
            ))}
          </View>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.background },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", padding: SPACING.md, borderBottomWidth: 1, borderBottomColor: COLORS.border },
  title: { color: COLORS.text, fontSize: 18, fontWeight: "900", letterSpacing: 2 },
  card: { backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border, padding: SPACING.md, marginBottom: SPACING.md },
  lvl: { color: COLORS.primary, fontSize: 10, letterSpacing: 2, fontWeight: "900" },
  pTitle: { color: COLORS.text, fontSize: 18, fontWeight: "900", marginTop: 4, marginBottom: SPACING.sm },
  ex: { color: COLORS.textMuted, fontSize: 13, marginTop: 2 },
});
