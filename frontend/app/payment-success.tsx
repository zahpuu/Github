import React, { useEffect, useRef, useState } from "react";
import { View, Text, StyleSheet, ActivityIndicator, TouchableOpacity } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { api } from "../src/api";
import { useAuth } from "../src/AuthContext";
import { COLORS, SPACING } from "../src/theme";

export default function PaymentSuccess() {
  const router = useRouter();
  const { session_id } = useLocalSearchParams<{ session_id: string }>();
  const { refresh } = useAuth();
  const [status, setStatus] = useState<"checking" | "paid" | "failed">("checking");
  const attempts = useRef(0);

  useEffect(() => {
    if (!session_id) { setStatus("failed"); return; }
    let cancelled = false;
    const poll = async () => {
      if (cancelled) return;
      if (attempts.current >= 10) { setStatus("failed"); return; }
      attempts.current += 1;
      try {
        const { data } = await api.get(`/payments/status/${session_id}`);
        if (data.payment_status === "paid") {
          await refresh();
          setStatus("paid");
          return;
        }
        if (data.status === "expired") { setStatus("failed"); return; }
      } catch { /* try again */ }
      setTimeout(poll, 2000);
    };
    poll();
    return () => { cancelled = true; };
  }, [session_id, refresh]);

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.center}>
        {status === "checking" && (
          <>
            <ActivityIndicator color={COLORS.primary} size="large" />
            <Text style={styles.title}>CONFIRMING PAYMENT</Text>
            <Text style={styles.sub}>Hang tight, flexing with Stripe…</Text>
          </>
        )}
        {status === "paid" && (
          <>
            <Ionicons name="checkmark-circle" size={72} color={COLORS.primary} />
            <Text style={styles.title}>WELCOME TO ELITE</Text>
            <Text style={styles.sub}>Lifetime access unlocked. Let&apos;s train.</Text>
            <TouchableOpacity testID="go-home-btn" style={styles.btn} onPress={() => router.replace("/(tabs)")}>
              <Text style={styles.btnText}>ENTER THE GYM</Text>
            </TouchableOpacity>
          </>
        )}
        {status === "failed" && (
          <>
            <Ionicons name="alert-circle" size={72} color={COLORS.error} />
            <Text style={styles.title}>PAYMENT NOT CONFIRMED</Text>
            <Text style={styles.sub}>If you completed payment, refresh later.</Text>
            <TouchableOpacity style={styles.btn} onPress={() => router.replace("/(tabs)")}>
              <Text style={styles.btnText}>BACK TO APP</Text>
            </TouchableOpacity>
          </>
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.background },
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: SPACING.lg },
  title: { color: COLORS.text, fontSize: 26, fontWeight: "900", letterSpacing: -0.5, marginTop: SPACING.lg, textAlign: "center" },
  sub: { color: COLORS.textMuted, fontSize: 14, marginTop: SPACING.sm, textAlign: "center" },
  btn: { backgroundColor: COLORS.primary, paddingHorizontal: SPACING.xl, paddingVertical: 16, marginTop: SPACING.xl },
  btnText: { color: COLORS.primaryText, fontWeight: "900", letterSpacing: 2 },
});
