import React, { useState } from "react";
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet, ImageBackground,
  KeyboardAvoidingView, Platform, ScrollView, Alert, ActivityIndicator,
} from "react-native";
import { useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { useAuth } from "../../src/AuthContext";
import { COLORS, SPACING } from "../../src/theme";

export default function Register() {
  const router = useRouter();
  const { register } = useAuth();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);

  const submit = async () => {
    if (!name.trim() || !email.trim() || password.length < 6) {
      Alert.alert("Missing", "Name, email, and password (6+ chars) required");
      return;
    }
    setLoading(true);
    try {
      await register(email.trim(), password, name.trim());
      router.replace("/onboarding");
    } catch (e: any) {
      Alert.alert("Sign up failed", e.message);
    } finally { setLoading(false); }
  };

  return (
    <ImageBackground
      source={{ uri: "https://images.pexels.com/photos/30672399/pexels-photo-30672399.jpeg?auto=compress&cs=tinysrgb&dpr=2&h=650&w=940" }}
      style={styles.bg}
    >
      <View style={styles.overlay} />
      <SafeAreaView style={{ flex: 1 }}>
        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={{ flex: 1 }}>
          <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
            <View style={{ marginTop: SPACING.xl }}>
              <Text style={styles.brand}>JOIN</Text>
              <View style={styles.accent} />
              <Text style={styles.subBrand}>THE IRON SQUAD</Text>
            </View>
            <View style={styles.form}>
              <Text style={styles.label}>NAME</Text>
              <TextInput testID="register-name-input" style={styles.input} placeholder="Your name" placeholderTextColor={COLORS.textDim}
                value={name} onChangeText={setName} />
              <Text style={styles.label}>EMAIL</Text>
              <TextInput testID="register-email-input" style={styles.input} placeholder="you@lmsdn.app"
                placeholderTextColor={COLORS.textDim} keyboardType="email-address" autoCapitalize="none"
                value={email} onChangeText={setEmail} />
              <Text style={styles.label}>PASSWORD</Text>
              <TextInput testID="register-password-input" style={styles.input} placeholder="At least 6 chars"
                placeholderTextColor={COLORS.textDim} secureTextEntry value={password} onChangeText={setPassword} />
              <TouchableOpacity testID="register-submit-button" style={styles.primaryBtn} onPress={submit} disabled={loading}>
                {loading ? <ActivityIndicator color={COLORS.primaryText} /> : <Text style={styles.primaryBtnText}>CREATE ACCOUNT</Text>}
              </TouchableOpacity>
              <TouchableOpacity testID="go-login" onPress={() => router.push("/(auth)/login")} style={{ marginTop: SPACING.md }}>
                <Text style={styles.linkText}>Have an account? <Text style={{ color: COLORS.primary }}>LOG IN</Text></Text>
              </TouchableOpacity>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </ImageBackground>
  );
}

const styles = StyleSheet.create({
  bg: { flex: 1, backgroundColor: COLORS.background },
  overlay: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(9,9,11,0.85)" },
  scroll: { flexGrow: 1, padding: SPACING.lg },
  brand: { color: COLORS.text, fontSize: 56, fontWeight: "900", letterSpacing: -2 },
  accent: { height: 6, width: 72, backgroundColor: COLORS.primary, marginTop: SPACING.sm },
  subBrand: { color: COLORS.textMuted, fontSize: 14, letterSpacing: 4, marginTop: SPACING.sm },
  form: { marginTop: SPACING.xl },
  label: { color: COLORS.textMuted, fontSize: 11, letterSpacing: 2, marginBottom: SPACING.xs, marginTop: SPACING.md },
  input: {
    backgroundColor: COLORS.background, borderWidth: 1, borderColor: COLORS.border,
    color: COLORS.text, padding: 16, fontSize: 16,
  },
  primaryBtn: { marginTop: SPACING.xl, backgroundColor: COLORS.primary, paddingVertical: 18, alignItems: "center" },
  primaryBtnText: { color: COLORS.primaryText, fontWeight: "900", letterSpacing: 2, fontSize: 15 },
  linkText: { color: COLORS.textMuted, textAlign: "center", fontSize: 13, letterSpacing: 1 },
});
