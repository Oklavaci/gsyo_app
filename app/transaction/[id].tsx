import React, { useEffect, useState } from 'react';
import { View, StyleSheet, ActivityIndicator, ScrollView } from 'react-native';
import { useLocalSearchParams, router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Text } from '../../components/ui/Text';
import { Button } from '../../components/ui/Button';
import { colors, spacing } from '../../components/ui/theme';
import { supabase } from '../../services/supabase/client';
import { formatTRY } from '../../utils/format';
import type { AssetRow, TransactionRow, UserRow } from '../../types/database';

interface DetailRow {
  label: string;
  value: string;
}

export default function TransactionDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [transaction, setTransaction] = useState<TransactionRow | null>(null);
  const [asset, setAsset] = useState<AssetRow | null>(null);
  const [executor, setExecutor] = useState<UserRow | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setIsLoading(true);
      setError(null);
      const { data, error: txnError } = await supabase.from('transactions').select('*, assets(*), users:executed_by(*)').eq('id', id).single();
      if (cancelled) return;
      if (txnError || !data) {
        setError(txnError?.message ?? 'Transaction not found');
      } else {
        setTransaction(data as unknown as TransactionRow);
        setAsset((data as any).assets);
        setExecutor((data as any).users);
      }
      setIsLoading(false);
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [id]);

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text variant="h1">Transaction detail</Text>

        {isLoading ? (
          <ActivityIndicator />
        ) : error ? (
          <Text tone="negative">{error}</Text>
        ) : transaction && asset ? (
          <View style={styles.rows}>
            <Row label="Asset" value={`${asset.symbol} — ${asset.name}`} />
            <Row label="Type" value={transaction.transaction_type} />
            <Row label="Date" value={new Date(transaction.transaction_date).toLocaleDateString()} />
            {Number(transaction.quantity) > 0 ? <Row label="Quantity" value={transaction.quantity} /> : null}
            {Number(transaction.unit_price) > 0 ? <Row label="Unit price" value={formatTRY(transaction.unit_price, { withCents: true })} /> : null}
            <Row label="Gross amount" value={formatTRY(transaction.gross_amount)} />
            <Row label="Commission" value={formatTRY(transaction.commission)} />
            <Row label="Tax" value={formatTRY(transaction.tax)} />
            <Row label="Other fees" value={formatTRY(transaction.other_fees)} />
            <Row label="Net amount" value={formatTRY(transaction.net_amount)} emphasize />
            {transaction.realized_profit_loss !== null ? (
              <Row
                label="Realized P/L"
                value={formatTRY(transaction.realized_profit_loss)}
                tone={Number(transaction.realized_profit_loss) >= 0 ? 'positive' : 'negative'}
              />
            ) : null}
            <Row label="Executed by" value={executor?.full_name ?? '—'} />
            {transaction.notes ? <Row label="Notes" value={transaction.notes} /> : null}
          </View>
        ) : null}

        <Button label="Close" variant="secondary" onPress={() => router.back()} />
      </ScrollView>
    </SafeAreaView>
  );
}

function Row({ label, value, tone, emphasize }: { label: string; value: string; tone?: 'positive' | 'negative'; emphasize?: boolean }) {
  return (
    <View style={styles.row}>
      <Text variant="body" tone="secondary">
        {label}
      </Text>
      <Text variant={emphasize ? 'bodyMedium' : 'body'} tone={tone ?? 'primary'}>
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, gap: spacing.xl },
  rows: { gap: spacing.sm },
  row: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: spacing.xs },
});
