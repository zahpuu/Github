import React, { useState } from "react";
import { View, Text, StyleSheet, TouchableOpacity, ImageBackground, ScrollView, Alert, ActivityIndicator, Platform, Linking } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { api, formatApiError } from "../src/api";
import { COLORS, SPACING } from "../src/theme";

const FEATURES = [
  "AI-powered food nutrition search",
  "Full macro breakdown charts",
  "Unlimited workout history",
  "Pre-built pro workout plans",
  "Water intake tracker",
  "Priority future features",
];

export default function Premium() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);

  const checkout = async () => {
    setLoading(true);
    try {
      const origin = Platform.OS === "web" && typeof window !== "undefined"
        ? window.location.origin
        : (process.env.EXPO_PUBLIC_BACKEND_URL as string);
      const { data } = await api.post("/payments/checkout", { origin_url: origin });
      if (Platform.OS === "web" && typeof window !== "undefined") {
        window.location.href = data.url;
      } else {
        await Linking.openURL(data.url);
      }
    } catch (e) {
      Alert.alert("Error", formatApiError(e));
    } finally {
      setLoading(false);
    }
  };

  return (
    <ImageBackground
      source={{ uri: "https://static.prod-images.emergentagent.com/jobs/85ebc406-b269-4b09-afa8-172e065219c2/images/eb9e16d73fa87efab3c7233f62138cf58c50401912c95fb5c707e491d863099e.png" }}
      style={styles.bg}
    >
      <View style={styles.overlay} />
      <SafeAreaView style={{ flex: 1 }}>
        <TouchableOpacity testID="premium-close" style={styles.close} onPress={() => router.back()}>
          <Ionicons name="close" size={28} color={COLORS.text} />
        </TouchableOpacity>
        <ScrollView contentContainerStyle={styles.scroll}>
          <View style={{ marginTop: SPACING.xl }}>
            <Text style={styles.title}>UNLOCK</Text>
            <Text style={styles.titleAccent}>ELITE</Text>
            <View style={styles.accentBar} />
            <Text style={styles.sub}>ONE-TIME £10 · LIFETIME ACCESS</Text>
          </View>

          <View style={styles.features}>
            {FEATURES.map((f) => (
              <View key={f} style={styles.featureRow}>
                <Ionicons name="checkmark-circle" size={22} color={COLORS.premium} />
                <Text style={styles.featureText}>{f}</Text>
              </View>
            ))}
          </View>
        </ScrollView>

        <View style={styles.footer}>
          <TouchableOpacity testID="stripe-checkout-btn" style={styles.ctaBtn} onPress={checkout} disabled={loading}>
            {loading ? <ActivityIndicator color={COLORS.premiumText} /> : (
              <>
                <Text style={styles.ctaText}>UPGRADE · £10</Text>
                <Ionicons name="arrow-forward" size={20} color={COLORS.premiumText} />
              </>
            )}
          </TouchableOpacity>
          <Text style={styles.disclaimer}>Secure payment via Stripe. One-time purchase.</Text>
        </View>
      </SafeAreaView>
    </ImageBackground>
  );
}

const styles = StyleSheet.create({
  bg: { flex: 1, backgroundColor: COLORS.background },
  overlay: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(9,9,11,0.75)" },
  close: { position: "absolute", top: SPACING.md, right: SPACING.md, zIndex: 10, padding: 8 },
  scroll: { flexGrow: 1, padding: SPACING.lg },
  title: { color: COLORS.text, fontSize: 54, fontWeight: "900", letterSpacing: -2 },
  titleAccent: { color: COLORS.premium, fontSize: 54, fontWeight: "900", letterSpacing: -2, marginTop: -8 },
  accentBar: { height: 6, width: 72, backgroundColor: COLORS.premium, marginTop: SPACING.sm },
  sub: { color: COLORS.textMuted, fontSize: 13, letterSpacing: 3, marginTop: SPACING.sm },
  features: { marginTop: SPACING.xl, gap: SPACING.md },
  featureRow: { flexDirection: "row", alignItems: "center", gap: SPACING.md, backgroundColor: "rgba(24,24,27,0.7)", padding: SPACING.md, borderWidth: 1, borderColor: COLORS.border },
  featureText: { color: COLORS.text, fontSize: 15, flex: 1 },
  footer: { padding: SPACING.md, borderTopWidth: 1, borderTopColor: COLORS.border, backgroundColor: COLORS.background },
  ctaBtn: { backgroundColor: COLORS.premium, paddingVertical: 18, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: SPACING.sm },
  ctaText: { color: COLORS.premiumText, fontWeight: "900", letterSpacing: 3, fontSize: 16 },
  disclaimer: { color: COLORS.textMuted, textAlign: "center", fontSize: 11, marginTop: SPACING.sm, letterSpacing: 1 },
});
