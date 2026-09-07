import React from 'react';
import { Tabs, Redirect } from 'expo-router';
import { Text } from 'react-native';
import { useAuth } from '../../hooks/useAuth';
import { colors } from '../../components/ui/theme';

function TabIcon({ symbol, focused }: { symbol: string; focused: boolean }) {
  return <Text style={{ fontSize: 20, opacity: focused ? 1 : 0.5 }}>{symbol}</Text>;
}

export default function TabsLayout() {
  const { session, isLoading } = useAuth();

  if (!isLoading && !session) {
    return <Redirect href="/(auth)/sign-in" />;
  }

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.accent,
        tabBarInactiveTintColor: colors.textTertiary,
        tabBarStyle: { borderTopColor: colors.border },
      }}
    >
      <Tabs.Screen
        name="home/index"
        options={{ title: 'Home', tabBarIcon: ({ focused }) => <TabIcon symbol="🏠" focused={focused} /> }}
      />
      <Tabs.Screen
        name="club/index"
        options={{ title: 'Club', tabBarIcon: ({ focused }) => <TabIcon symbol="👥" focused={focused} /> }}
      />
      <Tabs.Screen
        name="portfolio/index"
        options={{ title: 'Portfolio', tabBarIcon: ({ focused }) => <TabIcon symbol="📊" focused={focused} /> }}
      />
      <Tabs.Screen
        name="activity/index"
        options={{ title: 'Activity', tabBarIcon: ({ focused }) => <TabIcon symbol="🧾" focused={focused} /> }}
      />
      <Tabs.Screen
        name="governance/index"
        options={{ title: 'Governance', tabBarIcon: ({ focused }) => <TabIcon symbol="⚖️" focused={focused} /> }}
      />
    </Tabs>
  );
}
