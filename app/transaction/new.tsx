import React, { useState } from 'react';
import { View, TextInput, StyleSheet, ScrollView, Pressable } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Text } from '../../components/ui/Text';
import { FormHeader } from '../../components/ui/FormHeader';
import { Button } from '../../components/ui/Button';
import { colors, radii, spacing } from '../../components/ui/theme';
import { useAuth } from '../../hooks/useAuth';
import { useActiveClub } from '../../hooks/useActiveClub';
import { findOrCreateAsset, recordTransaction } from '../../services/portfolio/portfolioService';
import type { AssetClass, TransactionType } from '../../types/database';

const TRANSACTION_TYPES: TransactionType[] = ['BUY', 'SELL', 'DIVIDEND', 'INTEREST', 'FEE', 'TAX'];
const ASSET_CLASSES: AssetClass[] = ['STOCK', 'FUND', 'GOLD', 'BOND', 'CASH', 'DEPOSIT'];

export default function NewTransaction() {
  const { user } = useAuth();
  const { activeClub, isManager } = useActiveClub();

  const [transactionType, setTransactionType] = useState<TransactionType>('BUY');
  const [assetClass, setAssetClass] = useState<AssetClass>('STOCK');
  const [symbol, setSymbol] = useState('');
  const [name, setName] = useState('');
  const [quantity, setQuantity] = useState('');
  const [unitPrice, setUnitPrice] = useState('');
  const [grossAmount, setGrossAmount] = useState('');
  const [commission, setCommission] = useState('');
  const [tax, setTax] = useState('');
  const [otherFees, setOtherFees] = useState('');
  const [notes, setNotes] = useState('');
  const [showCosts, setShowCosts] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isBuyOrSell = transactionType === 'BUY' || transactionType === 'SELL';

  if (!activeClub || !user) return null;

  if (!isManager) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.content}>
          <Text variant="h1">Manager only</Text>
          <Text variant="body" tone="secondary">
            Only the club&apos;s Portfolio Manager can record investment transactions.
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
      const asset = await findOrCreateAsset({ symbol, name: name || symbol, assetClass });

      await recordTransaction({
        clubId: activeClub!.id,
        assetId: asset.id,
        transactionType,
        transactionDate: new Date().toISOString().slice(0, 10),
        quantity: isBuyOrSell ? Number(quantity || 0) : undefined,
        unitPrice: isBuyOrSell ? Number(unitPrice || 0) : undefined,
        grossAmountOverride: isBuyOrSell ? undefined : Number(grossAmount || 0),
        commission: Number(commission || 0),
        tax: Number(tax || 0),
        otherFees: Number(otherFees || 0),
        executedByUserId: user!.id,
        notes: notes || undefined,
      });

      router.back();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to record transaction');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
        <FormHeader title="Record transaction" />

        <Field label="Type">
          <Segmented options={TRANSACTION_TYPES} value={transactionType} onChange={(v) => setTransactionType(v as TransactionType)} />
        </Field>

        <Field label="Asset class">
          <Segmented options={ASSET_CLASSES} value={assetClass} onChange={(v) => setAssetClass(v as AssetClass)} />
        </Field>

        <Field label="Symbol">
          <TextInput accessibilityLabel="Symbol" style={styles.input} value={symbol} onChangeText={setSymbol} autoCapitalize="characters" placeholder="e.g. ASELS" placeholderTextColor={colors.textTertiary} />
        </Field>

        <Field label="Name (optional)">
          <TextInput accessibilityLabel="Name (optional)" style={styles.input} value={name} onChangeText={setName} placeholder="Asset name" placeholderTextColor={colors.textTertiary} />
        </Field>

        {isBuyOrSell ? (
          <>
            <Field label="Quantity">
              <TextInput accessibilityLabel="Quantity" style={styles.input} value={quantity} onChangeText={setQuantity} keyboardType="decimal-pad" placeholderTextColor={colors.textTertiary} />
            </Field>
            <Field label="Unit price (TRY)">
              <TextInput accessibilityLabel="Unit price (TRY)" style={styles.input} value={unitPrice} onChangeText={setUnitPrice} keyboardType="decimal-pad" placeholderTextColor={colors.textTertiary} />
            </Field>
          </>
        ) : (
          <Field label="Amount (TRY)">
            <TextInput accessibilityLabel="Amount (TRY)" style={styles.input} value={grossAmount} onChangeText={setGrossAmount} keyboardType="decimal-pad" placeholderTextColor={colors.textTertiary} />
          </Field>
        )}

        <Pressable accessibilityRole="button" accessibilityState={{ expanded: showCosts }} onPress={() => setShowCosts(!showCosts)} style={styles.costToggle}>
          <Text variant="bodyMedium" tone="accent">{showCosts ? '−' : '+'} Commission, tax and fees (optional)</Text>
        </Pressable>
        {showCosts ? <>
        <Field label="Commission (TRY)">
          <TextInput accessibilityLabel="Commission (TRY)" style={styles.input} value={commission} onChangeText={setCommission} keyboardType="decimal-pad" placeholderTextColor={colors.textTertiary} />
        </Field>
        <Field label="Tax (TRY)">
          <TextInput accessibilityLabel="Tax (TRY)" style={styles.input} value={tax} onChangeText={setTax} keyboardType="decimal-pad" placeholderTextColor={colors.textTertiary} />
        </Field>
        <Field label="Other fees (TRY)">
          <TextInput accessibilityLabel="Other fees (TRY)" style={styles.input} value={otherFees} onChangeText={setOtherFees} keyboardType="decimal-pad" placeholderTextColor={colors.textTertiary} />
        </Field>
        </> : null}
        <Field label="Notes (optional)">
          <TextInput accessibilityLabel="Notes (optional)" style={styles.input} value={notes} onChangeText={setNotes} placeholderTextColor={colors.textTertiary} />
        </Field>

        {error ? <Text tone="negative">{error}</Text> : null}

        <Button label="Record transaction" onPress={handleSubmit} loading={submitting} disabled={!symbol.trim() || (isBuyOrSell ? !Number.isFinite(Number(quantity)) || Number(quantity) <= 0 || !Number.isFinite(Number(unitPrice)) || Number(unitPrice) <= 0 : !Number.isFinite(Number(grossAmount)) || Number(grossAmount) <= 0)} />
        <Button label="Cancel" variant="secondary" onPress={() => router.back()} />
      </ScrollView>
    </SafeAreaView>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={{ gap: spacing.xs }}>
      <Text variant="label" tone="tertiary">
        {label.toUpperCase()}
      </Text>
      {children}
    </View>
  );
}

function Segmented<T extends string>({ options, value, onChange }: { options: T[]; value: T; onChange: (v: T) => void }) {
  return (
    <View style={styles.segmented}>
      {options.map((opt) => (
        <Pressable accessibilityRole="button" accessibilityState={{ selected: value === opt }} key={opt} onPress={() => onChange(opt)} style={[styles.segment, value === opt && styles.segmentActive]}>
          <Text variant="caption" tone={value === opt ? 'accent' : 'secondary'}>
            {opt}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.background },
  content: { width: '100%', maxWidth: 680, alignSelf: 'center', padding: spacing.lg, gap: spacing.lg },
  input: {
    minHeight: 48,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    fontSize: 15,
    color: colors.textPrimary,
  },
  costToggle: { minHeight: 48, justifyContent: 'center' },
  segmented: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  segment: { minHeight: 44, justifyContent: 'center', paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderRadius: radii.sm, backgroundColor: colors.surfaceMuted },
  segmentActive: { backgroundColor: colors.accentSoft, borderWidth: 1, borderColor: colors.accent },
});
