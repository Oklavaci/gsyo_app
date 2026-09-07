import React from 'react';
import { View, ActivityIndicator } from 'react-native';
import { Redirect } from 'expo-router';
import { useAuth } from '../hooks/useAuth';
import { Text } from '../components/ui/Text';
import { colors, spacing } from '../components/ui/theme';
import { isSupabaseConfigured } from '../services/supabase/client';
import { isDevMode } from '../utils/devMode';

export default function Index() {
  const { session, isLoading } = useAuth();

  if (!isSupabaseConfigured && !isDevMode) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background, padding: spacing.xl, gap: spacing.sm }}>
        <Text variant="h1">Supabase not configured</Text>
        <Text variant="body" tone="secondary" style={{ textAlign: 'center' }}>
          Set EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY in a .env file (see .env.example), then reload.
        </Text>
      </View>
    );
  }

  if (isLoading) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background }}>
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }

  return <Redirect href={session ? '/(tabs)/home' : '/(auth)/sign-in'} />;
}
