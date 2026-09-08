import React, { useState } from 'react';
import { View, ScrollView, StyleSheet, KeyboardAvoidingView, Platform } from 'react-native';
import { Link, router } from 'expo-router';
import { Text } from '../../components/ui/Text';
import { Button } from '../../components/ui/Button';
import { LabeledInput } from '../../components/forms/LabeledInput';
import { colors, spacing } from '../../components/ui/theme';
import { signUp } from '../../services/supabase/authService';

export default function SignUp() {
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [confirmationSent, setConfirmationSent] = useState(false);

  async function handleSignUp() {
    setError(null);
    setLoading(true);
    try {
      const result = await signUp({ email: email.trim(), password, fullName: fullName.trim() });
      if (result.session) {
        router.replace('/(tabs)/home');
      } else {
        setConfirmationSent(true);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to create account');
    } finally {
      setLoading(false);
    }
  }

  if (confirmationSent) {
    return (
      <View style={styles.container}>
        <Text variant="h1">Check your email</Text>
        <Text variant="body" tone="secondary">
          We sent a confirmation link to {email}. Confirm your address, then sign in.
        </Text>
        <Button label="Back to sign in" onPress={() => router.replace('/(auth)/sign-in')} />
      </View>
    );
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.background }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.container}>
      <View style={styles.header}>
        <Text variant="display">Create account</Text>
        <Text variant="body" tone="secondary">
          You&apos;ll join or create a club after signing up.
        </Text>
      </View>

      <View style={styles.form}>
        <LabeledInput
          label="Full name"
          autoComplete="name"
          placeholder="Your full name"
          placeholderTextColor={colors.textTertiary}
          value={fullName}
          onChangeText={setFullName}
        />
        <LabeledInput
          label="Email"
          autoComplete="email"
          placeholder="you@example.com"
          placeholderTextColor={colors.textTertiary}
          autoCapitalize="none"
          keyboardType="email-address"
          value={email}
          onChangeText={setEmail}
        />
        <LabeledInput
          label="Password"
          autoComplete="new-password"
          placeholder="Choose a password"
          placeholderTextColor={colors.textTertiary}
          secureTextEntry
          value={password}
          onChangeText={setPassword}
        />
        {error ? (
          <Text variant="caption" tone="negative">
            {error}
          </Text>
        ) : null}
        <Button label="Create account" onPress={handleSignUp} loading={loading} disabled={!email || !password || !fullName} />
      </View>

      <Link href="/(auth)/sign-in" asChild>
        <Text variant="body" tone="accent" style={styles.link}>
          Already have an account? Sign in
        </Text>
      </Link>
    </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flexGrow: 1, width: '100%', maxWidth: 480, alignSelf: 'center', backgroundColor: colors.background, padding: spacing.xl, justifyContent: 'center', gap: spacing.xxl },
  header: { gap: spacing.xs },
  form: { gap: spacing.md },
  link: { textAlign: 'center' },
});
