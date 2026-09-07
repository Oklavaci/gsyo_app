import React from 'react';
import { Stack } from 'expo-router';
import { ClubOnboardingProvider } from '../../hooks/useClubOnboarding';

export default function ClubCreateLayout() {
  return (
    <ClubOnboardingProvider>
      <Stack screenOptions={{ headerShown: false }} />
    </ClubOnboardingProvider>
  );
}
