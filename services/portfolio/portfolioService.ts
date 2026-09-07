import { supabase } from '../supabase/client';
import { logAuditEvent } from '../supabase/audit';
import { Decimal } from '../../domain/decimal';
import { applyBuy, applySell, type Position } from '../../domain/portfolio/positionEngine';
import {
  validateTransactionAgainstMandate,
  type Mandate,
  type PositionSnapshot,
  type MandateValidationResult,
} from '../../domain/mandate/mandateEngine';
import { computeDistribution } from '../../domain/distributions/distributionEngine';
import { getCurrentNav } from '../contributions/contributionsService';
import type {
  AssetRow,
  DistributionRow,
  DistributionRulesRow,
  MandateLimitRow,
  MandateRow,
  PositionRow,
  TransactionRow,
  TransactionType,
} from '../../types/database';

export class PortfolioServiceError extends Error {}
export class MandateViolationError extends PortfolioServiceError {
  constructor(public readonly result: MandateValidationResult) {
    super(result.violations.map((v) => v.message).join(' '));
  }
}

function requireData<T>(data: T | null, error: { message: string } | null, context: string): T {
  if (error) throw new PortfolioServiceError(`${context}: ${error.message}`);
  if (data === null) throw new PortfolioServiceError(`${context}: no data returned`);
  return data;
}

export interface PositionWithAsset extends PositionRow {
  assets: AssetRow;
}

export async function searchAssets(query: string): Promise<AssetRow[]> {
  const { data, error } = await supabase.from('assets').select('*').ilike('symbol', `%${query}%`).limit(10);
  if (error) throw new PortfolioServiceError(`searchAssets: ${error.message}`);
  return data ?? [];
}

export async function findOrCreateAsset(params: { symbol: string; name: string; assetClass: AssetRow['asset_class'] }): Promise<AssetRow> {
  const symbol = params.symbol.trim().toUpperCase();
  const { data: existing, error: findError } = await supabase
    .from('assets')
    .select('*')
    .eq('symbol', symbol)
    .eq('asset_class', params.assetClass)
    .maybeSingle();
  if (findError) throw new PortfolioServiceError(`findOrCreateAsset (lookup): ${findError.message}`);
  if (existing) return existing;

  const { data: created, error: createError } = await supabase
    .from('assets')
    .insert({ symbol, name: params.name.trim(), asset_class: params.assetClass, currency: 'TRY' })
    .select('*')
    .single();
  return requireData(created, createError, 'findOrCreateAsset (insert)');
}

export async function listPositions(clubId: string): Promise<PositionWithAsset[]> {
  const { data, error } = await supabase
    .from('positions')
    .select('*, assets(*)')
    .eq('club_id', clubId)
    .gt('quantity', 0)
    .order('market_value', { ascending: false });

  return requireData(data, error, 'listPositions') as unknown as PositionWithAsset[];
}

export interface TransactionWithAsset extends TransactionRow {
  assets: AssetRow;
}

export async function listTransactions(clubId: string, limit = 50): Promise<TransactionWithAsset[]> {
  const { data, error } = await supabase
    .from('transactions')
    .select('*, assets(*)')
    .eq('club_id', clubId)
    .order('transaction_date', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(limit);

  return requireData(data, error, 'listTransactions') as unknown as TransactionWithAsset[];
}

export interface ActiveMandate {
  mandate: MandateRow;
  limits: MandateLimitRow[];
}

export async function getActiveMandate(clubId: string): Promise<ActiveMandate | null> {
  const { data: mandate, error: mandateError } = await supabase
    .from('mandates')
    .select('*')
    .eq('club_id', clubId)
    .eq('status', 'ACTIVE')
    .maybeSingle();

  if (mandateError) throw new PortfolioServiceError(`getActiveMandate: ${mandateError.message}`);
  if (!mandate) return null;

  const { data: limits, error: limitsError } = await supabase
    .from('mandate_limits')
    .select('*')
    .eq('mandate_id', mandate.id);

  if (limitsError) throw new PortfolioServiceError(`getActiveMandate (limits): ${limitsError.message}`);

  return { mandate, limits: limits ?? [] };
}

function toMandateDomain(activeMandate: ActiveMandate): Mandate {
  return {
    id: activeMandate.mandate.id,
    version: activeMandate.mandate.version,
    limits: activeMandate.limits.map((l) => ({
      assetClass: l.asset_class,
      minimumPercentage: l.minimum_percentage,
      maximumPercentage: l.maximum_percentage,
    })),
    singleAssetMaxPercentage: activeMandate.mandate.single_asset_max_percentage,
    leverageAllowed: false,
    shortSellingAllowed: false,
    borrowingAllowed: false,
  };
}

export interface RecordTransactionInput {
  clubId: string;
  assetId: string;
  transactionType: TransactionType;
  transactionDate: string;
  quantity?: string | number;
  unitPrice?: string | number;
  commission?: string | number;
  tax?: string | number;
  otherFees?: string | number;
  /** Required for DIVIDEND/INTEREST/FEE/TAX, where there's no quantity/unit price. */
  grossAmountOverride?: string | number;
  executedByUserId: string;
  notes?: string;
}

/**
 * Records a BUY or SELL, enforcing the active mandate in the domain/backend
 * layer (spec section 19) before anything is persisted — a violation throws
 * MandateViolationError and no rows are written. Also keeps the `positions`
 * cache table consistent with the transaction ledger.
 */
export async function recordTransaction(input: RecordTransactionInput): Promise<TransactionRow> {
  const { data: asset, error: assetError } = await supabase
    .from('assets')
    .select('*')
    .eq('id', input.assetId)
    .single();
  const assetRow = requireData(asset, assetError, 'recordTransaction (asset lookup)') as AssetRow;

  const isBuyOrSell = input.transactionType === 'BUY' || input.transactionType === 'SELL';

  if (isBuyOrSell) {
    const activeMandate = await getActiveMandate(input.clubId);
    if (!activeMandate) {
      throw new PortfolioServiceError('Cannot record a BUY/SELL: this club has no ACTIVE investment mandate.');
    }

    const { data: allPositions, error: positionsError } = await supabase
      .from('positions')
      .select('asset_id, market_value, assets(asset_class)')
      .eq('club_id', input.clubId);
    if (positionsError) throw new PortfolioServiceError(`recordTransaction (positions): ${positionsError.message}`);

    const snapshots: PositionSnapshot[] = (allPositions ?? []).map((p: any) => ({
      assetId: p.asset_id,
      assetClass: p.assets.asset_class,
      marketValue: p.market_value,
    }));

    const grossAmount = new Decimal(input.quantity ?? 0).mul(input.unitPrice ?? 0);
    const validation = validateTransactionAgainstMandate(toMandateDomain(activeMandate), snapshots, {
      assetId: input.assetId,
      assetClass: assetRow.asset_class,
      type: input.transactionType as 'BUY' | 'SELL',
      amount: grossAmount,
    });

    if (!validation.allowed) {
      throw new MandateViolationError(validation);
    }
  }

  const { data: existingPositionRow } = await supabase
    .from('positions')
    .select('*')
    .eq('club_id', input.clubId)
    .eq('asset_id', input.assetId)
    .maybeSingle();

  const existingPosition: Position | null = existingPositionRow
    ? {
        assetId: input.assetId,
        quantity: existingPositionRow.quantity,
        averageCost: existingPositionRow.average_cost,
        costBasis: existingPositionRow.cost_basis,
      }
    : null;

  let grossAmount = new Decimal(input.grossAmountOverride ?? 0);
  let netAmount = grossAmount;
  let realizedPl: Decimal | null = null;
  let newPosition: Position | null = existingPosition;

  if (input.transactionType === 'BUY') {
    const result = applyBuy(existingPosition, {
      quantity: input.quantity ?? 0,
      unitPrice: input.unitPrice ?? 0,
      commission: input.commission,
      otherFees: input.otherFees,
    });
    result.position.assetId = input.assetId;
    newPosition = result.position;
    grossAmount = result.grossAmount;
    netAmount = result.netAmount;
  } else if (input.transactionType === 'SELL') {
    if (!existingPosition) {
      throw new PortfolioServiceError('Cannot SELL an asset the club does not currently hold.');
    }
    const result = applySell(existingPosition, {
      quantity: input.quantity ?? 0,
      unitPrice: input.unitPrice ?? 0,
      commission: input.commission,
      otherFees: input.otherFees,
    });
    newPosition = result.position;
    grossAmount = result.grossAmount;
    netAmount = result.netAmount;
    realizedPl = result.realizedProfitLoss;
  } else {
    // DIVIDEND / INTEREST: cash in. FEE / TAX: cash out. Amount comes from grossAmountOverride.
    netAmount = grossAmount;
  }

  const { data: txn, error: txnError } = await supabase
    .from('transactions')
    .insert({
      club_id: input.clubId,
      asset_id: input.assetId,
      transaction_type: input.transactionType,
      transaction_date: input.transactionDate,
      quantity: isBuyOrSell ? new Decimal(input.quantity ?? 0).toFixed(6) : 0,
      unit_price: isBuyOrSell ? new Decimal(input.unitPrice ?? 0).toFixed(6) : 0,
      gross_amount: grossAmount.toFixed(2),
      commission: new Decimal(input.commission ?? 0).toFixed(2),
      tax: new Decimal(input.tax ?? 0).toFixed(2),
      other_fees: new Decimal(input.otherFees ?? 0).toFixed(2),
      net_amount: netAmount.toFixed(2),
      realized_profit_loss: realizedPl ? realizedPl.toFixed(2) : null,
      executed_by: input.executedByUserId,
      notes: input.notes ?? null,
    })
    .select('*')
    .single();

  const transaction = requireData(txn, txnError, 'recordTransaction (insert)');

  if (isBuyOrSell && newPosition) {
    const currentPrice = input.unitPrice ?? existingPositionRow?.current_price ?? 0;
    const marketValue = new Decimal(newPosition.quantity).mul(currentPrice);
    const unrealizedPl = marketValue.sub(newPosition.costBasis);

    const { error: upsertError } = await supabase.from('positions').upsert(
      {
        club_id: input.clubId,
        asset_id: input.assetId,
        quantity: new Decimal(newPosition.quantity).toFixed(6),
        average_cost: new Decimal(newPosition.averageCost).toFixed(6),
        cost_basis: new Decimal(newPosition.costBasis).toFixed(2),
        current_price: new Decimal(currentPrice).toFixed(6),
        market_value: marketValue.toFixed(2),
        unrealized_profit_loss: unrealizedPl.toFixed(2),
      },
      { onConflict: 'club_id,asset_id' }
    );

    if (upsertError) throw new PortfolioServiceError(`recordTransaction (position upsert): ${upsertError.message}`);
  }

  await logAuditEvent({
    clubId: input.clubId,
    userId: input.executedByUserId,
    eventType: `TRANSACTION_${input.transactionType}`,
    entityType: 'transaction',
    entityId: transaction.id,
    eventData: { assetId: input.assetId, symbol: assetRow.symbol, netAmount: transaction.net_amount },
  });

  return transaction;
}

/**
 * Validates a hypothetical BUY/SELL against the active mandate without
 * persisting anything — used by the transaction form to show a live
 * "would be rejected" warning before the manager submits.
 */
export interface CreateMandateInput {
  clubId: string;
  version: number;
  limits: { assetClass: PositionSnapshot['assetClass']; minimumPercentage: number; maximumPercentage: number }[];
  singleAssetMaxPercentage: number;
  createdByUserId: string;
}

/** Creates a new DRAFT mandate version. Activation is a separate, governance-gated step. */
export async function createMandateVersion(input: CreateMandateInput): Promise<MandateRow> {
  const { data: mandate, error: mandateError } = await supabase
    .from('mandates')
    .insert({
      club_id: input.clubId,
      version: input.version,
      status: 'DRAFT',
      single_asset_max_percentage: input.singleAssetMaxPercentage,
      leverage_allowed: false,
      short_selling_allowed: false,
      borrowing_allowed: false,
      created_by: input.createdByUserId,
    })
    .select('*')
    .single();

  const mandateRow = requireData(mandate, mandateError, 'createMandateVersion');

  const { error: limitsError } = await supabase.from('mandate_limits').insert(
    input.limits.map((l) => ({
      mandate_id: mandateRow.id,
      asset_class: l.assetClass,
      minimum_percentage: l.minimumPercentage,
      maximum_percentage: l.maximumPercentage,
    }))
  );
  if (limitsError) throw new PortfolioServiceError(`createMandateVersion (limits): ${limitsError.message}`);

  await logAuditEvent({
    clubId: input.clubId,
    userId: input.createdByUserId,
    eventType: 'MANDATE_VERSION_CREATED',
    entityType: 'mandate',
    entityId: mandateRow.id,
    eventData: { version: input.version },
  });

  return mandateRow;
}

/**
 * Activates a mandate version. This should only be called after the
 * required governance approval has been recorded (spec section 5: mandate
 * changes go through governance) — the caller is responsible for checking
 * that via domain/governance/governanceEngine before invoking this.
 */
export async function activateMandate(clubId: string, mandateId: string, effectiveDate: string, actingUserId: string): Promise<void> {
  const { error: archiveError } = await supabase.from('mandates').update({ status: 'ARCHIVED' }).eq('club_id', clubId).eq('status', 'ACTIVE');
  if (archiveError) throw new PortfolioServiceError(`activateMandate (archive previous): ${archiveError.message}`);

  const { error } = await supabase.from('mandates').update({ status: 'ACTIVE', effective_date: effectiveDate }).eq('id', mandateId);
  if (error) throw new PortfolioServiceError(`activateMandate: ${error.message}`);

  await logAuditEvent({ clubId, userId: actingUserId, eventType: 'MANDATE_ACTIVATED', entityType: 'mandate', entityId: mandateId });
}

export async function previewMandateValidation(params: {
  clubId: string;
  assetId: string;
  assetClass: PositionSnapshot['assetClass'];
  transactionType: 'BUY' | 'SELL';
  amount: string | number;
}): Promise<MandateValidationResult> {
  const activeMandate = await getActiveMandate(params.clubId);
  if (!activeMandate) {
    throw new PortfolioServiceError('This club has no ACTIVE investment mandate.');
  }

  const { data: allPositions, error } = await supabase
    .from('positions')
    .select('asset_id, market_value, assets(asset_class)')
    .eq('club_id', params.clubId);
  if (error) throw new PortfolioServiceError(`previewMandateValidation: ${error.message}`);

  const snapshots: PositionSnapshot[] = (allPositions ?? []).map((p: any) => ({
    assetId: p.asset_id,
    assetClass: p.assets.asset_class,
    marketValue: p.market_value,
  }));

  return validateTransactionAgainstMandate(toMandateDomain(activeMandate), snapshots, {
    assetId: params.assetId,
    assetClass: params.assetClass,
    type: params.transactionType,
    amount: params.amount,
  });
}

export async function getDistributionRules(clubId: string): Promise<DistributionRulesRow | null> {
  const { data, error } = await supabase.from('distribution_rules').select('*').eq('club_id', clubId).maybeSingle();
  if (error) throw new PortfolioServiceError(`getDistributionRules: ${error.message}`);
  return data;
}

export async function listDistributions(clubId: string): Promise<DistributionRow[]> {
  const { data, error } = await supabase
    .from('distributions')
    .select('*')
    .eq('club_id', clubId)
    .order('distribution_date', { ascending: false });
  return requireData(data, error, 'listDistributions');
}

/**
 * Computes an annual profit distribution using the domain distribution
 * engine and records it (and each member's share) permanently. Per spec
 * section 16, this only calculates and records — it never moves real money.
 */
export async function computeAndRecordDistribution(params: {
  clubId: string;
  distributableProfit: string | number;
  actingUserId: string;
}): Promise<DistributionRow> {
  const rules = await getDistributionRules(params.clubId);
  if (!rules) throw new PortfolioServiceError('No distribution rules configured for this club.');

  const [{ data: members, error: membersError }, currentNav] = await Promise.all([
    supabase.from('memberships').select('id, current_units').eq('club_id', params.clubId).eq('status', 'ACTIVE'),
    getCurrentNav(params.clubId),
  ]);
  if (membersError) throw new PortfolioServiceError(`computeAndRecordDistribution (members): ${membersError.message}`);

  const result = computeDistribution(
    params.distributableProfit,
    rules.distribution_percentage,
    (members ?? []).map((m) => ({ membershipId: m.id, units: m.current_units }))
  );

  const { data: distribution, error: distributionError } = await supabase
    .from('distributions')
    .insert({
      club_id: params.clubId,
      distributable_profit: new Decimal(params.distributableProfit).toFixed(2),
      distribution_percentage: rules.distribution_percentage,
      total_distribution: result.totalDistribution.toFixed(2),
      nav_before_distribution: currentNav.toFixed(6),
      status: 'CALCULATED',
    })
    .select('*')
    .single();

  const distributionRow = requireData(distribution, distributionError, 'computeAndRecordDistribution (insert)');

  const { error: membersInsertError } = await supabase.from('distribution_members').insert(
    result.perMember.map((m) => ({
      distribution_id: distributionRow.id,
      member_id: m.membershipId,
      units_at_distribution: m.unitsAtDistribution.toFixed(6),
      ownership_percentage: m.ownershipPercentage.toFixed(6),
      distribution_amount: m.distributionAmount.toFixed(2),
    }))
  );
  if (membersInsertError) {
    throw new PortfolioServiceError(`computeAndRecordDistribution (members insert): ${membersInsertError.message}`);
  }

  await logAuditEvent({
    clubId: params.clubId,
    userId: params.actingUserId,
    eventType: 'DISTRIBUTION_RECORDED',
    entityType: 'distribution',
    entityId: distributionRow.id,
    eventData: { totalDistribution: distributionRow.total_distribution },
  });

  return distributionRow;
}
