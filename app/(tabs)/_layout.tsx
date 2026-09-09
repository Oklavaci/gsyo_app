import React from 'react';
import { Tabs, Redirect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { TabIcon } from '../../components/ui/TabIcon';
import { useAuth } from '../../hooks/useAuth';
import { colors } from '../../components/ui/theme';

export default function TabsLayout() {
  const { session, isLoading } = useAuth();
  const insets = useSafeAreaInsets();

  if (!isLoading && !session) {
    return <Redirect href="/(auth)/sign-in" />;
  }

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.accent,
        tabBarInactiveTintColor: colors.textTertiary,
        tabBarStyle: { borderTopColor: colors.border, backgroundColor: colors.surface, height: 60 + Math.max(insets.bottom, 8), paddingTop: 8, paddingBottom: Math.max(insets.bottom, 8) },
        tabBarLabelStyle: { fontSize: 11, fontWeight: '600' },
        tabBarHideOnKeyboard: true,
      }}
    >
      <Tabs.Screen
        name="home/index"
        options={{ title: 'Home', tabBarIcon: ({ focused }) => <TabIcon name="home" focused={focused} /> }}
      />
      <Tabs.Screen
        name="club/index"
        options={{ title: 'Club', tabBarIcon: ({ focused }) => <TabIcon name="club" focused={focused} /> }}
      />
      <Tabs.Screen
        name="portfolio/index"
        options={{ title: 'Portfolio', tabBarIcon: ({ focused }) => <TabIcon name="portfolio" focused={focused} /> }}
      />
      <Tabs.Screen
        name="activity/index"
        options={{ title: 'Activity', tabBarIcon: ({ focused }) => <TabIcon name="activity" focused={focused} /> }}
      />
      <Tabs.Screen
        name="governance/index"
        options={{ title: 'Governance', tabBarIcon: ({ focused }) => <TabIcon name="governance" focused={focused} /> }}
      />
    </Tabs>
  );
}
