import React, { useEffect, useMemo, useState } from 'react';
import { View, TextInput, StyleSheet, ScrollView, ActivityIndicator } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Text } from '../../components/ui/Text';
import { FormHeader } from '../../components/ui/FormHeader';
import { Button } from '../../components/ui/Button';
import { colors, radii, spacing } from '../../components/ui/theme';
import { useAuth } from '../../hooks/useAuth';
import { useActiveClub } from '../../hooks/useActiveClub';
import { getValuationPreview, recordValuation, type ValuationPreview } from '../../services/portfolio/portfolioService';
import { computePortfolioValuation, ValuationEngineError, type ValuationEntry } from '../../domain/portfolio/valuationEngine';
import { Decimal } from '../../domain/decimal';
import { formatTRY, formatDate } from '../../utils/format';

export default function NewValuation() {
  const { user } = useAuth();
  const { activeClub, isManager, refresh: refreshActiveClub } = useActiveClub();

  const [preview, setPreview] = useState<ValuationPreview | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [prices, setPrices] = useState<Record<string, string>>({});
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    if (!activeClub) return;
    let cancelled = false;
    setLoadingPreview(true);
    setLoadError(null);
    getValuationPreview(activeClub.id)
      .then((result) => {
        if (cancelled) return;
        setPreview(result);
        const initialPrices: Record<string, string> = {};
        for (const p of result.positions) initialPrices[p.assetId] = p.lastPrice.toString();
        setPrices(initialPrices);
      })
      .catch((e) => !cancelled && setLoadError(e instanceof Error ? e.message : 'Failed to load current positions'))
      .finally(() => !cancelled && setLoadingPreview(false));
    return () => {
      cancelled = true;
    };
  }, [activeClub]);

  // Live, client-side preview of totals as the Manager types — the same
  // domain function the server call uses, so what's shown here is exactly
  // what will be recorded. Incomplete entries just fail this preview
  // silently (no crash); the real validation error surfaces on submit.
  const livePreview = useMemo(() => {
    if (!preview) return null;
    try {
      const entries: ValuationEntry[] = preview.positions
        .filter((p) => prices[p.assetId]?.trim())
        .map((p) => ({ assetId: p.assetId, price: prices[p.assetId] }));
      return computePortfolioValuation(
        preview.positions.map((p) => ({ assetId: p.assetId, quantity: p.quantity })),
        entries,
        preview.cash,
        preview.totalUnits
      );
    } catch {
      return null;
    }
  }, [preview, prices]);

  if (!activeClub || !user) return null;

  if (!isManager) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.content}>
          <Text variant="h1">Manager only</Text>
          <Text variant="body" tone="secondary">
            Only the club&apos;s Portfolio Manager can record an official valuation.
          </Text>
          <Button label="Close" variant="secondary" onPress={() => router.back()} />
        </View>
      </SafeAreaView>
    );
  }

  async function handleSubmit() {
    if (!preview) return;
    setSubmitError(null);
    setSubmitting(true);
    try {
      const entries = preview.positions.map((p) => ({ assetId: p.assetId, price: prices[p.assetId] ?? '' }));
      await recordValuation({
        clubId: activeClub!.id,
        entries,
        note: note.trim() || undefined,
        actingUserId: user!.id,
      });
      await refreshActiveClub();
      router.back();
    } catch (e) {
      setSubmitError(
        e instanceof ValuationEngineError || e instanceof Error ? e.message : 'Failed to record valuation'
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
        <FormHeader title="Record valuation" />
        <Text variant="body" tone="secondary">
          Enter today&apos;s price for every position the club currently holds. Cash is pulled automatically from the
          contribution/transaction ledger — it isn&apos;t editable here.
        </Text>

        {preview?.lastValuation ? (
          <Text variant="caption" tone="tertiary">
            Last valuation: {formatDate(preview.lastValuation.valuation_date)}, NAV {new Decimal(preview.lastValuation.nav).toFixed(2)}
          </Text>
        ) : null}

        {loadingPreview ? (
          <ActivityIndicator />
        ) : loadError ? (
          <Text tone="negative">{loadError}</Text>
        ) : preview ? (
          <>
            {preview.positions.length === 0 ? (
              <Text variant="body" tone="secondary">
                No positions to price yet — record a BUY first.
              </Text>
            ) : (
              preview.positions.map((p) => (
                <View key={p.assetId} style={styles.positionRow}>
                  <View style={{ flex: 1 }}>
                    <Text variant="bodyMedium">{p.symbol}</Text>
                    <Text variant="caption" tone="tertiary">
                      {p.assetClass} · {p.quantity.toString()} units
                    </Text>
                  </View>
                  <TextInput
                    accessibilityLabel={`${p.symbol} price in TRY`}
                    style={styles.priceInput}
                    value={prices[p.assetId] ?? ''}
                    onChangeText={(v) => setPrices((prev) => ({ ...prev, [p.assetId]: v }))}
                    keyboardType="decimal-pad"
                    placeholder="Price"
                    placeholderTextColor={colors.textTertiary}
                  />
                </View>
              ))
            )}

            <View style={styles.summaryCard}>
              <SummaryRow label="Cash (from ledger)" value={formatTRY(preview.cash)} />
              <SummaryRow label="Total units" value={preview.totalUnits.toString()} />
              <SummaryRow
                label="Total portfolio value"
                value={livePreview ? formatTRY(livePreview.totalPortfolioValue) : '—'}
                emphasized
              />
              <SummaryRow label="New NAV" value={livePreview ? livePreview.nav.toFixed(2) : '—'} emphasized />
              {!livePreview ? (
                <Text variant="caption" tone="tertiary">
                  Enter a price for every position above to see the resulting NAV.
                </Text>
              ) : null}
            </View>

            <View style={{ gap: spacing.xs }}>
              <Text variant="label" tone="tertiary">
                SOURCE / NOTE (OPTIONAL)
              </Text>
              <TextInput
                style={styles.input}
                value={note}
                onChangeText={setNote}
                placeholder="e.g. broker statement, year-end appraisal"
                placeholderTextColor={colors.textTertiary}
              />
            </View>

            {submitError ? <Text tone="negative">{submitError}</Text> : null}

            <Button
              label="Save valuation"
              onPress={handleSubmit}
              loading={submitting}
              disabled={!livePreview || preview.positions.length === 0}
            />
          </>
        ) : null}

        <Button label="Cancel" variant="secondary" onPress={() => router.back()} />
      </ScrollView>
    </SafeAreaView>
  );
}

function SummaryRow({ label, value, emphasized }: { label: string; value: string; emphasized?: boolean }) {
  return (
    <View style={styles.summaryRow}>
      <Text variant="body" tone="secondary">
        {label}
      </Text>
      <Text variant={emphasized ? 'h2' : 'bodyMedium'} tone={emphasized ? 'accent' : undefined}>
        {value}
      </Text>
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
  positionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.divider,
    paddingTop: spacing.sm,
  },
  priceInput: {
    minHeight: 48,
    width: 110,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    borderRadius: radii.md,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.sm,
    fontSize: 15,
    color: colors.textPrimary,
    textAlign: 'right',
  },
  summaryCard: {
    gap: spacing.sm,
    backgroundColor: colors.surfaceMuted,
    borderRadius: radii.md,
    padding: spacing.md,
  },
  summaryRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, justifyContent: 'space-between', alignItems: 'center' },
});
