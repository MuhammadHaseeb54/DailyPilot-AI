import React from "react";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { Tabs } from "expo-router";
import { StyleSheet, View } from "react-native";

import { useTheme } from "../../src/context/ThemeContext";

export default function TabsLayout() {
  const { colors, gradients, shadows } = useTheme();

  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textMuted,
        headerShown: false,
        tabBarShowLabel: true,
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: "800",
          marginBottom: 4,
        },
        tabBarStyle: {
          position: "absolute",
          left: 16,
          right: 16,
          bottom: 14,
          height: 68,
          borderRadius: 30,
          backgroundColor: colors.surface,
          borderTopWidth: 0,
          borderWidth: 1.2,
          borderColor: colors.border,
          paddingTop: 6,
          paddingBottom: 6,
          ...shadows.floatingDock,
        },
      }}
    >
      <Tabs.Screen
        name="home"
        options={{
          title: "Home",
          tabBarIcon: ({ color, focused }) => (
            <Ionicons name={focused ? "home" : "home-outline"} color={color} size={22} />
          ),
        }}
      />
      <Tabs.Screen
        name="tasks"
        options={{
          title: "Tasks",
          tabBarIcon: ({ color, focused }) => (
            <Ionicons name={focused ? "checkbox" : "checkbox-outline"} color={color} size={22} />
          ),
        }}
      />
      <Tabs.Screen
        name="assistant"
        options={{
          title: "Ask AI",
          tabBarLabel: () => null,
          tabBarIcon: () => (
            <View style={styles.orbContainer}>
              <LinearGradient
                colors={gradients.aiOrb}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={[styles.centerOrb, { borderColor: colors.surface }, shadows.orb]}
              >
                <Ionicons name="sparkles" color="#FFFFFF" size={24} />
              </LinearGradient>
            </View>
          ),
        }}
      />
      <Tabs.Screen
        name="schedule"
        options={{
          title: "Schedule",
          tabBarIcon: ({ color, focused }) => (
            <Ionicons name={focused ? "calendar" : "calendar-outline"} color={color} size={22} />
          ),
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: "Profile",
          tabBarIcon: ({ color, focused }) => (
            <Ionicons
              name={focused ? "person-circle" : "person-circle-outline"}
              color={color}
              size={24}
            />
          ),
        }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  orbContainer: {
    top: -12,
    alignItems: "center",
    justifyContent: "center",
  },
  centerOrb: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 4,
  },
});
