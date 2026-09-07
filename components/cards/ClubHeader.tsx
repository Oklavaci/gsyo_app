import React, { useState } from 'react';
import { View, StyleSheet, Pressable, Modal, FlatList } from 'react-native';
import { router } from 'expo-router';
import { Text } from '../ui/Text';
import { colors, radii, spacing } from '../ui/theme';
import { useActiveClub } from '../../hooks/useActiveClub';
import { signOut } from '../../services/supabase/authService';

export function ClubHeader({ title }: { title: string }) {
  const { activeClub, clubs, setActiveClubId } = useActiveClub();
  const [pickerOpen, setPickerOpen] = useState(false);
  const canSwitch = clubs.length > 1;

  async function handleSignOut() {
    await signOut();
    router.replace('/(auth)/sign-in');
  }

  return (
    <View style={styles.row}>
      <View style={{ flex: 1 }}>
        <Text variant="display">{title}</Text>
        {activeClub ? (
          <Text variant="body" tone="secondary">
            {activeClub.name}
          </Text>
        ) : null}
      </View>
      {canSwitch ? (
        <Pressable onPress={() => setPickerOpen(true)} style={styles.switcher}>
          <Text variant="caption" tone="accent">
            Switch
          </Text>
        </Pressable>
      ) : null}
      <Pressable onPress={handleSignOut} style={styles.switcher}>
        <Text variant="caption" tone="accent">
          Sign out
        </Text>
      </Pressable>

      <Modal visible={pickerOpen} transparent animationType="fade" onRequestClose={() => setPickerOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setPickerOpen(false)}>
          <View style={styles.sheet}>
            <Text variant="h2">Your clubs</Text>
            <FlatList
              data={clubs}
              keyExtractor={(item) => item.club.id}
              renderItem={({ item }) => (
                <Pressable
                  style={styles.option}
                  onPress={() => {
                    setActiveClubId(item.club.id);
                    setPickerOpen(false);
                  }}
                >
                  <Text variant="bodyMedium">{item.club.name}</Text>
                </Pressable>
              )}
            />
          </View>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md },
  switcher: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radii.sm,
    backgroundColor: colors.accentSoft,
  },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.3)', justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radii.lg,
    borderTopRightRadius: radii.lg,
    padding: spacing.lg,
    gap: spacing.md,
    maxHeight: '60%',
  },
  option: { paddingVertical: spacing.md, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.divider },
});
