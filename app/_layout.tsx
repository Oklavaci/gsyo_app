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
            <Stack.Screen name="contribution" options={{ presentation: 'modal', headerShown: false }} />
            <Stack.Screen name="transaction" options={{ presentation: 'modal', headerShown: false }} />
            <Stack.Screen name="valuation" options={{ presentation: 'modal', headerShown: false }} />
            <Stack.Screen name="meeting" options={{ presentation: 'modal', headerShown: false }} />
            <Stack.Screen name="decision" options={{ presentation: 'modal', headerShown: false }} />
          </Stack>
        </ActiveClubProvider>
      </AuthProvider>
    </SafeAreaProvider>
  );
}
