import React from 'react';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider } from '../hooks/useAuth';
import { ActiveClubProvider } from '../hooks/useActiveClub';

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <AuthProvider>
        <ActiveClubProvider>
          <StatusBar style="dark" />
          <Stack screenOptions={{ headerShown: false }}>
            <Stack.Screen name="(auth)" />
            <Stack.Screen name="(tabs)" />
            <Stack.Screen name="club-create" options={{ presentation: 'modal', headerShown: false }} />
            <Stack.Screen name="contribution/new" options={{ presentation: 'modal', headerShown: false }} />
            <Stack.Screen name="contribution/[id]" options={{ presentation: 'modal', headerShown: false }} />
            <Stack.Screen name="transaction/new" options={{ presentation: 'modal', headerShown: false }} />
            <Stack.Screen name="transaction/[id]" options={{ presentation: 'modal', headerShown: false }} />
            <Stack.Screen name="valuation/new" options={{ presentation: 'modal', headerShown: false }} />
            <Stack.Screen name="meeting/new" options={{ presentation: 'modal', headerShown: false }} />
            <Stack.Screen name="decision/new" options={{ presentation: 'modal', headerShown: false }} />
            <Stack.Screen name="decision/[id]" options={{ presentation: 'modal', headerShown: false }} />
          </Stack>
        </ActiveClubProvider>
      </AuthProvider>
    </SafeAreaProvider>
  );
}
