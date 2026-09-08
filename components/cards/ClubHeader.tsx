import React, { useState } from 'react';
import { View, StyleSheet, Pressable, Modal, FlatList } from 'react-native';
import { router } from 'expo-router';
import { Text } from '../ui/Text';
import { Button } from '../ui/Button';
import { colors, radii, spacing } from '../ui/theme';
import { useActiveClub } from '../../hooks/useActiveClub';
import { signOut } from '../../services/supabase/authService';
import { isDevMode } from '../../utils/devMode';
export function ClubHeader({ title }: { title: string }) {
  const { activeClub, clubs, setActiveClubId } = useActiveClub();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);
  async function handleSignOut() {
    setLeaving(true); setError(null);
    try { await signOut(); setOpen(false); router.replace('/(auth)/sign-in'); }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not sign out. Please try again.'); }
    finally { setLeaving(false); }
  }
  return (
    <View style={styles.header}>
      <View style={styles.row}>
        <Pressable accessibilityRole="button" accessibilityLabel="Open club and account menu" onPress={() => setOpen(true)} style={styles.club}>
          <View style={styles.monogram}><Text variant="bodyMedium" tone="accent">{activeClub?.name.charAt(0).toUpperCase() ?? 'G'}</Text></View>
          <Text variant="caption" tone="secondary" numberOfLines={1} style={{ flexShrink: 1 }}>{activeClub?.name ?? 'Group Finance'}</Text>
          <Text tone="secondary">⌄</Text>
        </Pressable>
        {isDevMode ? <Text variant="label" tone="secondary">DEMO</Text> : null}
      </View>
      <Text variant="display" accessibilityRole="header">{title}</Text>
      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <View style={styles.backdrop}>
          <Pressable accessibilityRole="button" accessibilityLabel="Close account menu" style={StyleSheet.absoluteFill} onPress={() => setOpen(false)} />
          <View style={styles.sheet}>
            <Text variant="h2">Your clubs</Text>
            <FlatList data={clubs} keyExtractor={(item) => item.club.id} renderItem={({ item }) => (
              <Pressable accessibilityRole="button" accessibilityState={{ selected: item.club.id === activeClub?.id }} style={styles.option} onPress={() => { setActiveClubId(item.club.id); setOpen(false); }}>
                <Text variant="bodyMedium" style={{ flex: 1 }}>{item.club.name}</Text>
                {item.club.id === activeClub?.id ? <Text tone="accent">Selected</Text> : null}
              </Pressable>
            )} />
            {error ? <Text tone="negative" accessibilityRole="alert">{error}</Text> : null}
            {!isDevMode ? <Button label="Sign out" variant="secondary" onPress={handleSignOut} loading={leaving} /> : <Text variant="caption" tone="secondary">Demo preview · sample data only</Text>}
            <Button label="Done" onPress={() => setOpen(false)} />
          </View>
        </View>
      </Modal>
    </View>
  );
}
const styles = StyleSheet.create({
  header: { gap: spacing.md, paddingBottom: spacing.xs },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  club: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 44, flexShrink: 1 },
  monogram: { width: 32, height: 32, borderRadius: 10, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' },
  backdrop: { flex: 1, backgroundColor: 'rgba(16,35,30,0.35)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: colors.surface, borderTopLeftRadius: radii.lg, borderTopRightRadius: radii.lg, padding: spacing.xl, paddingBottom: 36, gap: spacing.lg, maxHeight: '75%' },
  option: { flexDirection: 'row', gap: spacing.md, paddingVertical: spacing.lg, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.divider },
});
