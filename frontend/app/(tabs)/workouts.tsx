import React, { useCallback, useState } from "react";
import { View, Text, StyleSheet, FlatList, TouchableOpacity, Alert } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { api } from "../../src/api";
import { useAuth } from "../../src/AuthContext";
import { COLORS, SPACING } from "../../src/theme";

export default function Workouts() {
  const router = useRouter();
  const { user } = useAuth();
  const [data, setData] = useState<any>({ items: [], total: 0, limit: 10, is_premium: false });

  const load = useCallback(async () => {
    try { const r = await api.get("/workouts"); setData(r.data); } catch { /* ignore */ }
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const del = async (id: string) => {
    try { await api.delete(`/workouts/${id}`); load(); } catch (e: any) { Alert.alert("Error", e.message); }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <Text style={styles.title}>WORKOUTS</Text>
        <Text style={styles.subtitle}>{data.total} TOTAL SESSIONS</Text>
      </View>

      {!user?.is_premium && false && data.total >= data.limit && (
        <TouchableOpacity style={styles.lockCard} onPress={() => router.push("/premium")} testID="workout-history-lock">
          <Ionicons name="lock-closed" size={16} color={COLORS.premium} />
          <Text style={styles.lockText}>History capped at {data.limit}. Unlock unlimited with Elite.</Text>
        </TouchableOpacity>
      )}

      <FlatList
        data={data.items}
        keyExtractor={(i: any) => i.id}
        contentContainerStyle={{ padding: SPACING.md, paddingBottom: 120 }}
        ListEmptyComponent={<Text style={styles.empty}>No workouts yet. Crush one today.</Text>}
        renderItem={({ item }) => (
          <View style={styles.card}>
            <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
              <Text style={styles.wTitle}>{item.title}</Text>
              <TouchableOpacity onPress={() => del(item.id)} testID={`delete-workout-${item.id}`}>
                <Ionicons name="trash-outline" size={18} color={COLORS.textMuted} />
              </TouchableOpacity>
            </View>
            <Text style={styles.wDate}>{new Date(item.created_at).toLocaleDateString()} • {item.exercises.length} exercises</Text>
            {item.exercises.slice(0, 3).map((ex: any, i: number) => (
              <Text key={i} style={styles.exRow}>• {ex.name} — {ex.sets.length} sets</Text>
            ))}
          </View>
        )}
      />

      <TouchableOpacity testID="add-workout-fab" style={styles.fab} onPress={() => router.push("/workout-new")}>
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
  card: { backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border, padding: SPACING.md, marginBottom: SPACING.sm },
  wTitle: { color: COLORS.text, fontSize: 17, fontWeight: "900" },
  wDate: { color: COLORS.textMuted, fontSize: 11, letterSpacing: 1, marginTop: 4, marginBottom: SPACING.sm },
  exRow: { color: COLORS.textMuted, fontSize: 13, marginTop: 2 },
  empty: { color: COLORS.textMuted, textAlign: "center", padding: SPACING.xl },
  fab: {
    position: "absolute", right: SPACING.md, bottom: SPACING.lg,
    backgroundColor: COLORS.primary, width: 56, height: 56,
    alignItems: "center", justifyContent: "center",
  },
  lockCard: { flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.premium, padding: SPACING.md, margin: SPACING.md },
  lockText: { color: COLORS.text, fontSize: 13, flex: 1 },
});
