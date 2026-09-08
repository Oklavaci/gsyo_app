import React, { useState } from 'react';
import { View, ScrollView, StyleSheet, KeyboardAvoidingView, Platform } from 'react-native';
import { Link, router } from 'expo-router';
import { Text } from '../../components/ui/Text';
import { Button } from '../../components/ui/Button';
import { LabeledInput } from '../../components/forms/LabeledInput';
import { colors, spacing } from '../../components/ui/theme';
import { signIn } from '../../services/supabase/authService';

export default function SignIn() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSignIn() {
    setError(null);
    setLoading(true);
    try {
      await signIn({ email: email.trim(), password });
      router.replace('/(tabs)/home');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to sign in');
    } finally {
      setLoading(false);
    }
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.background }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.container}>
      <View style={styles.header}>
        <Text variant="display">Group Finance</Text>
        <Text variant="body" tone="secondary">
          Sign in to your investment club.
        </Text>
      </View>

      <View style={styles.form}>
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
          autoComplete="current-password"
          placeholder="Your password"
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
        <Button label="Sign in" onPress={handleSignIn} loading={loading} disabled={!email || !password} />
      </View>

      <Link href="/(auth)/sign-up" asChild>
        <Text variant="body" tone="accent" style={styles.link}>
          New here? Create an account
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
