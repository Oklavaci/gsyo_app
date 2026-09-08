import React, { useState } from 'react';
import { View, TextInput, StyleSheet, ScrollView, Pressable, Alert } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Text } from '../../components/ui/Text';
import { Button } from '../../components/ui/Button';
import { colors, radii, spacing } from '../../components/ui/theme';
import { useAuth } from '../../hooks/useAuth';
import { useActiveClub } from '../../hooks/useActiveClub';
import { findOrCreateAsset, previewMandateValidation, recordTransaction, MandateViolationError } from '../../services/portfolio/portfolioService';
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

      if (isBuyOrSell) {
        const amount = Number(quantity || 0) * Number(unitPrice || 0);
        const validation = await previewMandateValidation({
          clubId: activeClub!.id,
          assetId: asset.id,
          assetClass,
          transactionType: transactionType as 'BUY' | 'SELL',
          amount,
        });
        if (!validation.allowed) {
          Alert.alert('Transaction Rejected', validation.violations.map((v) => v.message).join('\n\n'));
          setSubmitting(false);
          return;
        }
      }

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
      if (e instanceof MandateViolationError) {
        Alert.alert('Transaction Rejected', e.result.violations.map((v) => v.message).join('\n\n'));
      } else {
        setError(e instanceof Error ? e.message : 'Failed to record transaction');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text variant="h1">Record transaction</Text>

        <Field label="Type">
          <Segmented options={TRANSACTION_TYPES} value={transactionType} onChange={(v) => setTransactionType(v as TransactionType)} />
        </Field>

        <Field label="Asset class">
          <Segmented options={ASSET_CLASSES} value={assetClass} onChange={(v) => setAssetClass(v as AssetClass)} />
        </Field>

        <Field label="Symbol">
          <TextInput style={styles.input} value={symbol} onChangeText={setSymbol} autoCapitalize="characters" placeholder="e.g. ASELS" placeholderTextColor={colors.textTertiary} />
        </Field>

        <Field label="Name (optional)">
          <TextInput style={styles.input} value={name} onChangeText={setName} placeholder="Asset name" placeholderTextColor={colors.textTertiary} />
        </Field>

        {isBuyOrSell ? (
          <>
            <Field label="Quantity">
              <TextInput style={styles.input} value={quantity} onChangeText={setQuantity} keyboardType="decimal-pad" placeholderTextColor={colors.textTertiary} />
            </Field>
            <Field label="Unit price (TRY)">
              <TextInput style={styles.input} value={unitPrice} onChangeText={setUnitPrice} keyboardType="decimal-pad" placeholderTextColor={colors.textTertiary} />
            </Field>
          </>
        ) : (
          <Field label="Amount (TRY)">
            <TextInput style={styles.input} value={grossAmount} onChangeText={setGrossAmount} keyboardType="decimal-pad" placeholderTextColor={colors.textTertiary} />
          </Field>
        )}

        <Field label="Commission (TRY)">
          <TextInput style={styles.input} value={commission} onChangeText={setCommission} keyboardType="decimal-pad" placeholderTextColor={colors.textTertiary} />
        </Field>
        <Field label="Tax (TRY)">
          <TextInput style={styles.input} value={tax} onChangeText={setTax} keyboardType="decimal-pad" placeholderTextColor={colors.textTertiary} />
        </Field>
        <Field label="Other fees (TRY)">
          <TextInput style={styles.input} value={otherFees} onChangeText={setOtherFees} keyboardType="decimal-pad" placeholderTextColor={colors.textTertiary} />
        </Field>
        <Field label="Notes (optional)">
          <TextInput style={styles.input} value={notes} onChangeText={setNotes} placeholderTextColor={colors.textTertiary} />
        </Field>

        {error ? <Text tone="negative">{error}</Text> : null}

        <Button label="Record transaction" onPress={handleSubmit} loading={submitting} disabled={!symbol} />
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
        <Pressable key={opt} onPress={() => onChange(opt)} style={[styles.segment, value === opt && styles.segmentActive]}>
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
  content: { padding: spacing.lg, gap: spacing.lg },
  input: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    fontSize: 15,
    color: colors.textPrimary,
  },
  segmented: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  segment: { paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderRadius: radii.sm, backgroundColor: colors.surfaceMuted },
  segmentActive: { backgroundColor: colors.accentSoft },
});
