import React from 'react';
import { View, StyleSheet } from 'react-native';
import { router } from 'expo-router';
import { Text } from '../ui/Text';
import { Button } from '../ui/Button';
import { spacing } from '../ui/theme';

export function EmptyClubState() {
  return (
    <View style={styles.container}>
      <Text variant="h1">No club yet</Text>
      <Text variant="body" tone="secondary" style={styles.body}>
        Create an investment club to start tracking contributions, portfolio performance, and governance together.
      </Text>
      <Button label="Create a club" onPress={() => router.push('/club-create')} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { paddingVertical: spacing.xxl, gap: spacing.md, alignItems: 'flex-start' },
  body: { marginBottom: spacing.sm },
});
