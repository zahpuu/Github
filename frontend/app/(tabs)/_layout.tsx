import React from "react";
import { Tabs } from "expo-router";
import { Ionicons, Feather } from "@expo/vector-icons";
import { COLORS } from "../../src/theme";

export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarStyle: {
          backgroundColor: COLORS.background,
          borderTopColor: COLORS.border,
          borderTopWidth: 1,
          height: 64,
          paddingBottom: 8,
          paddingTop: 8,
        },
        tabBarActiveTintColor: COLORS.primary,
        tabBarInactiveTintColor: "#52525B",
        tabBarLabelStyle: { fontSize: 10, letterSpacing: 1, textTransform: "uppercase", fontWeight: "700" },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{ title: "Home", tabBarIcon: ({ color, size }) => <Ionicons name="home-outline" size={size} color={color} />, tabBarButtonTestID: "tab-home" }}
      />
      <Tabs.Screen
        name="workouts"
        options={{ title: "Workouts", tabBarIcon: ({ color, size }) => <Ionicons name="barbell-outline" size={size} color={color} />, tabBarButtonTestID: "tab-workouts" }}
      />
      <Tabs.Screen
        name="food"
        options={{ title: "Food", tabBarIcon: ({ color, size }) => <Ionicons name="nutrition-outline" size={size} color={color} />, tabBarButtonTestID: "tab-food" }}
      />
      <Tabs.Screen
        name="progress"
        options={{ title: "Progress", tabBarIcon: ({ color, size }) => <Feather name="trending-up" size={size} color={color} />, tabBarButtonTestID: "tab-progress" }}
      />
      <Tabs.Screen
        name="profile"
        options={{ title: "Profile", tabBarIcon: ({ color, size }) => <Ionicons name="person-outline" size={size} color={color} />, tabBarButtonTestID: "tab-profile" }}
      />
    </Tabs>
  );
}
