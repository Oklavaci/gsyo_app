import React, { useState } from 'react';
import { View, ScrollView, StyleSheet } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Text } from '../../components/ui/Text';
import { FormHeader } from '../../components/ui/FormHeader';
import { Button } from '../../components/ui/Button';
import { LabeledInput } from '../../components/forms/LabeledInput';
import { colors, spacing } from '../../components/ui/theme';
import { useAuth } from '../../hooks/useAuth';
import { useActiveClub } from '../../hooks/useActiveClub';
import { scheduleMeeting } from '../../services/governance/governanceService';

export default function NewMeeting() {
  const { user } = useAuth();
  const { activeClub, isAdmin } = useActiveClub();
  const [title, setTitle] = useState('');
  const [date, setDate] = useState('');
  const [agenda, setAgenda] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!activeClub || !user) return null;

  if (!isAdmin) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.content}>
          <Text variant="h1">Admin only</Text>
          <Text variant="body" tone="secondary">
            Only club admins can schedule meetings.
          </Text>
          <Button label="Close" variant="secondary" onPress={() => router.back()} />
        </View>
      </SafeAreaView>
    );
  }

  async function handleSubmit() {
    setError(null);
    setSubmitting(true);
    try {
      await scheduleMeeting({
        clubId: activeClub!.id,
        title,
        meetingDate: new Date(date).toISOString(),
        agenda: agenda.trim() || undefined,
        createdByUserId: user!.id,
      });
      router.back();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to schedule meeting');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
        <FormHeader title="Schedule meeting" />
        <LabeledInput label="Title" placeholder="e.g. Monthly club review" placeholderTextColor={colors.textTertiary} value={title} onChangeText={setTitle} />
        <LabeledInput label="Date (YYYY-MM-DD)" placeholder="2026-10-01" placeholderTextColor={colors.textTertiary} value={date} onChangeText={setDate} />
        <LabeledInput
          label="Agenda (optional)"
          style={styles.multiline}
          placeholder="Agenda (optional)"
          placeholderTextColor={colors.textTertiary}
          value={agenda}
          onChangeText={setAgenda}
          multiline
        />
        {error ? <Text tone="negative">{error}</Text> : null}
        <Button label="Schedule" onPress={handleSubmit} loading={submitting} disabled={!title || !date} />
        <Button label="Cancel" variant="secondary" onPress={() => router.back()} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.background },
  content: { width: '100%', maxWidth: 680, alignSelf: 'center', padding: spacing.lg, gap: spacing.lg },
  multiline: { minHeight: 90, textAlignVertical: 'top' },
});
