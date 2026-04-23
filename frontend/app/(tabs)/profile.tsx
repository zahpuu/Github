import React from "react";
import { View, Text, StyleSheet, TouchableOpacity, ImageBackground, Alert, Platform } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useAuth } from "../../src/AuthContext";
import { COLORS, SPACING } from "../../src/theme";

export default function Profile() {
  const { user, logout } = useAuth();
  const router = useRouter();

  const doLogout = async () => {
    await logout();
    router.replace("/(auth)/login");
  };

  const handleLogout = () => {
    if (Platform.OS === "web") {
      // Alert.alert doesn't render on Expo web — use native confirm
      const ok = typeof window !== "undefined" && window.confirm("Log out of LMSDN?");
      if (ok) doLogout();
      return;
    }
    Alert.alert("Log out", "Are you sure?", [
      { text: "Cancel", style: "cancel" },
      { text: "Log out", style: "destructive", onPress: doLogout },
    ]);
  };

  return (
    <SafeAreaView style={styles.safe}>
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
          {user?.is_premium && (
            <View style={styles.premiumPill} testID="profile-premium-badge">
              <Ionicons name="flash" size={12} color={COLORS.premiumText} />
              <Text style={styles.premiumPillText}>ELITE LIFETIME</Text>
            </View>
          )}
        </View>
      </ImageBackground>

      <View style={{ padding: SPACING.md }}>
        {!user?.is_premium && (
          <TouchableOpacity testID="profile-upgrade-btn" style={styles.upgradeCard} onPress={() => router.push("/premium")}>
            <Ionicons name="flash" size={24} color={COLORS.premiumText} />
            <View style={{ flex: 1, marginLeft: SPACING.md }}>
              <Text style={styles.upgradeTitle}>UPGRADE TO ELITE</Text>
              <Text style={styles.upgradeSub}>£10 lifetime · unlock everything</Text>
            </View>
            <Ionicons name="chevron-forward" size={20} color={COLORS.premiumText} />
          </TouchableOpacity>
        )}

        <Row icon="barbell-outline" label="My Workouts" onPress={() => router.push("/(tabs)/workouts")} testID="row-workouts" />
        <Row icon="nutrition-outline" label="My Food Diary" onPress={() => router.push("/(tabs)/food")} testID="row-food" />
        <Row icon="trending-up" label="Progress" onPress={() => router.push("/(tabs)/progress")} testID="row-progress" feather />
        <Row icon="log-out-outline" label="Log Out" onPress={handleLogout} testID="logout-btn" danger />
      </View>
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
  premiumPill: { flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: COLORS.premium, paddingHorizontal: 10, paddingVertical: 6, marginTop: SPACING.sm },
  premiumPillText: { color: COLORS.premiumText, fontSize: 10, fontWeight: "900", letterSpacing: 2 },
  upgradeCard: { flexDirection: "row", alignItems: "center", backgroundColor: COLORS.premium, padding: SPACING.md, marginBottom: SPACING.md },
  upgradeTitle: { color: COLORS.premiumText, fontWeight: "900", letterSpacing: 2, fontSize: 14 },
  upgradeSub: { color: COLORS.premiumText, fontSize: 12, marginTop: 2, opacity: 0.9 },
  row: { flexDirection: "row", alignItems: "center", gap: SPACING.md, backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border, padding: SPACING.md, marginBottom: SPACING.sm },
  rowText: { flex: 1, color: COLORS.text, fontSize: 15, fontWeight: "700" },
});
