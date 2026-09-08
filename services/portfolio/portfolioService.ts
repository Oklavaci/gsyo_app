import { supabase } from '../supabase/client';
import { logAuditEvent } from '../supabase/audit';
import { Decimal } from '../../domain/decimal';
import { applyBuy, applySell, computeUnrealizedPL, type Position } from '../../domain/portfolio/positionEngine';
import {
  validateTransactionAgainstMandate,
  type Mandate,
  type PositionSnapshot,
  type MandateValidationResult,
} from '../../domain/mandate/mandateEngine';
import {
  computeAvailableCash,
  computeDistributableProfit,
  planDistribution,
  type DistributionPlan,
} from '../../domain/distributions/distributableProfit';
import {
  computePortfolioValuation,
  type ExistingPosition,
  type ValuationEntry,
  type PortfolioValuation,
} from '../../domain/portfolio/valuationEngine';
import { rebuildPositionsFromLedger, type LedgerTransaction } from '../../domain/portfolio/positionProjection';
import { getCurrentNav, getTotalConfirmedContributions } from '../contributions/contributionsService';
import { getActiveMemberUnits } from '../clubs/clubsService';
import { isDevMode } from '../../utils/devMode';
import * as dev from '../../dev/fixtures';
import type {
  AssetRow,
  DistributionRow,
  DistributionRulesRow,
  MandateLimitRow,
  MandateRow,
  PositionRow,
  TransactionRow,
  TransactionType,
  ValuationRow,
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
  if (isDevMode) {
    const q = query.trim().toUpperCase();
    return dev.assets.filter((a) => a.symbol.includes(q)).slice(0, 10);
  }

  const { data, error } = await supabase.from('assets').select('*').ilike('symbol', `%${query}%`).limit(10);
  if (error) throw new PortfolioServiceError(`searchAssets: ${error.message}`);
  return data ?? [];
}

export async function findOrCreateAsset(params: { symbol: string; name: string; assetClass: AssetRow['asset_class'] }): Promise<AssetRow> {
  const symbol = params.symbol.trim().toUpperCase();

  if (isDevMode) {
    const existing = dev.assets.find((a) => a.symbol === symbol && a.asset_class === params.assetClass);
    if (existing) return existing;
    const created: AssetRow = { id: dev.genId('dev-asset'), symbol, name: params.name.trim(), asset_class: params.assetClass, currency: 'TRY', external_identifier: null, created_at: new Date().toISOString() };
    dev.assets.push(created);
    return created;
  }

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

function devPositionWithAsset(p: PositionRow): PositionWithAsset {
  const asset = dev.assets.find((a) => a.id === p.asset_id)!;
  return { ...p, assets: asset };
}

export async function listPositions(clubId: string): Promise<PositionWithAsset[]> {
  if (isDevMode) {
    return dev.positions
      .filter((p) => Number(p.quantity) > 0)
      .map(devPositionWithAsset)
      .sort((a, b) => Number(b.market_value) - Number(a.market_value));
  }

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
  if (isDevMode) {
    return [...dev.transactions]
      .sort((a, b) => b.transaction_date.localeCompare(a.transaction_date) || b.created_at.localeCompare(a.created_at))
      .slice(0, limit)
      .map((t) => ({ ...t, assets: dev.assets.find((a) => a.id === t.asset_id)! }));
  }

  const { data, error } = await supabase
    .from('transactions')
    .select('*, assets(*)')
    .eq('club_id', clubId)
    .order('transaction_date', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(limit);

  return requireData(data, error, 'listTransactions') as unknown as TransactionWithAsset[];
}

export interface TransactionDetail {
  transaction: TransactionRow;
  asset: AssetRow;
  executor: { full_name: string } | null;
}

export async function getTransactionDetail(transactionId: string): Promise<TransactionDetail> {
  if (isDevMode) {
    const transaction = dev.transactions.find((t) => t.id === transactionId);
    if (!transaction) throw new PortfolioServiceError('getTransactionDetail: not found');
    const asset = dev.assets.find((a) => a.id === transaction.asset_id)!;
    const executor = dev.users.find((u) => u.id === transaction.executed_by) ?? null;
    return { transaction, asset, executor: executor ? { full_name: executor.full_name } : null };
  }

  const { data, error } = await supabase.from('transactions').select('*, assets(*), users:executed_by(*)').eq('id', transactionId).single();
  if (error || !data) throw new PortfolioServiceError(`getTransactionDetail: ${error?.message ?? 'not found'}`);
  return { transaction: data as unknown as TransactionRow, asset: (data as any).assets, executor: (data as any).users };
}

export interface ActiveMandate {
  mandate: MandateRow;
  limits: MandateLimitRow[];
}

export async function getActiveMandate(clubId: string): Promise<ActiveMandate | null> {
  if (isDevMode) {
    return dev.mandate.status === 'ACTIVE' ? { mandate: dev.mandate, limits: dev.mandateLimits } : null;
  }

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
async function getAssetById(assetId: string): Promise<AssetRow> {
  if (isDevMode) {
    const asset = dev.assets.find((a) => a.id === assetId);
    if (!asset) throw new PortfolioServiceError('recordTransaction (asset lookup): not found');
    return asset;
  }
  const { data, error } = await supabase.from('assets').select('*').eq('id', assetId).single();
  return requireData(data, error, 'recordTransaction (asset lookup)') as AssetRow;
}

async function getClubPositionSnapshots(clubId: string): Promise<PositionSnapshot[]> {
  if (isDevMode) {
    return dev.positions.map((p) => ({ assetId: p.asset_id, assetClass: dev.assets.find((a) => a.id === p.asset_id)!.asset_class, marketValue: p.market_value }));
  }
  const { data, error } = await supabase.from('positions').select('asset_id, market_value, assets(asset_class)').eq('club_id', clubId);
  if (error) throw new PortfolioServiceError(`recordTransaction (positions): ${error.message}`);
  return (data ?? []).map((p: any) => ({ assetId: p.asset_id, assetClass: p.assets.asset_class, marketValue: p.market_value }));
}

async function getPositionRow(clubId: string, assetId: string): Promise<PositionRow | null> {
  if (isDevMode) return dev.positions.find((p) => p.asset_id === assetId) ?? null;
  const { data } = await supabase.from('positions').select('*').eq('club_id', clubId).eq('asset_id', assetId).maybeSingle();
  return data ?? null;
}

export async function recordTransaction(input: RecordTransactionInput): Promise<TransactionRow> {
  const assetRow = await getAssetById(input.assetId);

  const isBuyOrSell = input.transactionType === 'BUY' || input.transactionType === 'SELL';

  if (isBuyOrSell) {
    const activeMandate = await getActiveMandate(input.clubId);
    if (!activeMandate) {
      throw new PortfolioServiceError('Cannot record a BUY/SELL: this club has no ACTIVE investment mandate.');
    }

    const snapshots = await getClubPositionSnapshots(input.clubId);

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

  const existingPositionRow = await getPositionRow(input.clubId, input.assetId);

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
      tax: input.tax,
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

  const transactionInsert = {
    club_id: input.clubId,
    asset_id: input.assetId,
    transaction_type: input.transactionType,
    transaction_date: input.transactionDate,
    quantity: isBuyOrSell ? new Decimal(input.quantity ?? 0).toFixed(6) : '0',
    unit_price: isBuyOrSell ? new Decimal(input.unitPrice ?? 0).toFixed(6) : '0',
    gross_amount: grossAmount.toFixed(2),
    commission: new Decimal(input.commission ?? 0).toFixed(2),
    tax: new Decimal(input.tax ?? 0).toFixed(2),
    other_fees: new Decimal(input.otherFees ?? 0).toFixed(2),
    net_amount: netAmount.toFixed(2),
    realized_profit_loss: realizedPl ? realizedPl.toFixed(2) : null,
    executed_by: input.executedByUserId,
    notes: input.notes ?? null,
  };

  let transaction: TransactionRow;
  if (isDevMode) {
    transaction = { id: dev.genId('dev-txn'), created_at: new Date().toISOString(), ...transactionInsert };
    dev.transactions.unshift(transaction);
  } else {
    const { data: txn, error: txnError } = await supabase.from('transactions').insert(transactionInsert).select('*').single();
    transaction = requireData(txn, txnError, 'recordTransaction (insert)');
  }

  if (isBuyOrSell && newPosition) {
    const currentPrice = input.unitPrice ?? existingPositionRow?.current_price ?? 0;
    const marketValue = new Decimal(newPosition.quantity).mul(currentPrice);
    const unrealizedPl = marketValue.sub(newPosition.costBasis);
    const positionUpsert: PositionRow = {
      id: existingPositionRow?.id ?? dev.genId('dev-position'),
      club_id: input.clubId,
      asset_id: input.assetId,
      quantity: new Decimal(newPosition.quantity).toFixed(6),
      average_cost: new Decimal(newPosition.averageCost).toFixed(6),
      cost_basis: new Decimal(newPosition.costBasis).toFixed(2),
      current_price: new Decimal(currentPrice).toFixed(6),
      market_value: marketValue.toFixed(2),
      unrealized_profit_loss: unrealizedPl.toFixed(2),
      updated_at: new Date().toISOString(),
    };

    if (isDevMode) {
      const index = dev.positions.findIndex((p) => p.asset_id === input.assetId);
      if (index >= 0) dev.positions[index] = positionUpsert;
      else dev.positions.push(positionUpsert);
    } else {
      const { error: upsertError } = await supabase.from('positions').upsert(
        { club_id: positionUpsert.club_id, asset_id: positionUpsert.asset_id, quantity: positionUpsert.quantity, average_cost: positionUpsert.average_cost, cost_basis: positionUpsert.cost_basis, current_price: positionUpsert.current_price, market_value: positionUpsert.market_value, unrealized_profit_loss: positionUpsert.unrealized_profit_loss },
        { onConflict: 'club_id,asset_id' }
      );
      if (upsertError) throw new PortfolioServiceError(`recordTransaction (position upsert): ${upsertError.message}`);
    }
  }

  // Every transaction type moves cash — including DIVIDEND/INTEREST/FEE/TAX,
  // which have no offsetting position of their own — so the cache's CASH
  // row must be resynced here regardless of transaction type.
  await syncCashPosition(input.clubId);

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

  const snapshots = await getClubPositionSnapshots(params.clubId);

  return validateTransactionAgainstMandate(toMandateDomain(activeMandate), snapshots, {
    assetId: params.assetId,
    assetClass: params.assetClass,
    type: params.transactionType,
    amount: params.amount,
  });
}

export async function getDistributionRules(clubId: string): Promise<DistributionRulesRow | null> {
  if (isDevMode) return dev.distributionRules;

  const { data, error } = await supabase.from('distribution_rules').select('*').eq('club_id', clubId).maybeSingle();
  if (error) throw new PortfolioServiceError(`getDistributionRules: ${error.message}`);
  return data;
}

export async function listDistributions(clubId: string): Promise<DistributionRow[]> {
  if (isDevMode) return [...dev.distributions].sort((a, b) => b.distribution_date.localeCompare(a.distribution_date));

  const { data, error } = await supabase
    .from('distributions')
    .select('*')
    .eq('club_id', clubId)
    .order('distribution_date', { ascending: false });
  return requireData(data, error, 'listDistributions');
}

/**
 * Ledger inputs for distribution planning, summed from the immutable
 * transaction/contribution/distribution records — never from the derived
 * `positions`/`valuations` cache tables, and never from a manually edited
 * balance. `distributionsAlreadyPaid` only counts RECORDED (approved)
 * distributions — a merely CALCULATED estimate is a draft that hasn't
 * actually paid anything out yet, so it must not reduce future profit.
 */
export async function getDistributionLedgerSummary(clubId: string): Promise<{
  confirmedContributions: Decimal;
  realizedGainsFromSales: Decimal;
  dividendsReceived: Decimal;
  interestReceived: Decimal;
  buyNetCost: Decimal;
  sellNetProceeds: Decimal;
  feesAndTaxesPaid: Decimal;
  distributionsAlreadyPaid: Decimal;
}> {
  const zero = new Decimal(0);
  const sumWhere = (rows: TransactionRow[], type: TransactionType, field: 'net_amount' | 'realized_profit_loss') =>
    rows.filter((t) => t.transaction_type === type).reduce((sum, t) => sum.add(t[field] ?? 0), zero);

  const [transactions, distributions, confirmedContributions] = await Promise.all([
    isDevMode ? Promise.resolve(dev.transactions as TransactionRow[]) : fetchAllTransactions(clubId),
    listDistributions(clubId),
    getTotalConfirmedContributions(clubId),
  ]);

  return {
    confirmedContributions,
    realizedGainsFromSales: sumWhere(transactions, 'SELL', 'realized_profit_loss'),
    dividendsReceived: sumWhere(transactions, 'DIVIDEND', 'net_amount'),
    interestReceived: sumWhere(transactions, 'INTEREST', 'net_amount'),
    buyNetCost: sumWhere(transactions, 'BUY', 'net_amount'),
    sellNetProceeds: sumWhere(transactions, 'SELL', 'net_amount'),
    feesAndTaxesPaid: sumWhere(transactions, 'FEE', 'net_amount').add(sumWhere(transactions, 'TAX', 'net_amount')),
    distributionsAlreadyPaid: distributions
      .filter((d) => d.status === 'RECORDED')
      .reduce((sum, d) => sum.add(d.total_distribution), zero),
  };
}

async function fetchAllTransactions(clubId: string): Promise<TransactionRow[]> {
  const { data, error } = await supabase.from('transactions').select('*').eq('club_id', clubId);
  if (error) throw new PortfolioServiceError(`fetchAllTransactions: ${error.message}`);
  return data ?? [];
}

export interface DistributionEstimate extends DistributionPlan {
  distributableProfit: Decimal;
  distributionPercentage: Decimal;
  availableCash: Decimal;
}

/**
 * A read-only preview of what an annual distribution would pay out right
 * now — never persisted. This is what the Portfolio tab shows as
 * "estimated", kept explicitly separate from computeAndRecordDistribution,
 * which is the only function that actually writes an approved distribution.
 */
export async function estimateDistribution(clubId: string): Promise<DistributionEstimate> {
  const rules = await getDistributionRules(clubId);
  if (!rules) throw new PortfolioServiceError('No distribution rules configured for this club.');

  const [ledger, memberUnits] = await Promise.all([getDistributionLedgerSummary(clubId), getActiveMemberUnits(clubId)]);

  const profit = computeDistributableProfit({
    realizedGainsFromSales: ledger.realizedGainsFromSales,
    dividendsReceived: ledger.dividendsReceived,
    interestReceived: ledger.interestReceived,
    feesAndTaxesPaid: ledger.feesAndTaxesPaid,
    priorRealizedLossesCarriedForward: 0, // already reflected: realizedGainsFromSales is the all-time cumulative sum
    cumulativeProfitAlreadyDistributed: ledger.distributionsAlreadyPaid,
  });

  const availableCash = computeAvailableCash({
    confirmedContributions: ledger.confirmedContributions,
    sellNetProceeds: ledger.sellNetProceeds,
    dividendsReceived: ledger.dividendsReceived,
    interestReceived: ledger.interestReceived,
    buyNetCost: ledger.buyNetCost,
    feesAndTaxesPaid: ledger.feesAndTaxesPaid,
    distributionsAlreadyPaid: ledger.distributionsAlreadyPaid,
  });

  const plan = planDistribution({
    distributableProfit: profit.cumulativeDistributableProfit,
    distributionPercentage: rules.distribution_percentage,
    availableCash,
    members: memberUnits,
  });

  return {
    ...plan,
    distributableProfit: profit.cumulativeDistributableProfit,
    distributionPercentage: new Decimal(rules.distribution_percentage),
    availableCash,
  };
}

/**
 * Computes and permanently records an approved annual distribution (and
 * each member's share), bounded by both the club's distribution policy and
 * its actual available cash. Per spec section 16, this only calculates and
 * records — it never moves real money. Unlike estimateDistribution, calling
 * this is the approval act: the resulting row is written with status
 * RECORDED, not the draft CALCULATED status.
 */
export async function computeAndRecordDistribution(params: { clubId: string; actingUserId: string }): Promise<DistributionRow> {
  const [estimate, currentNav] = await Promise.all([estimateDistribution(params.clubId), getCurrentNav(params.clubId)]);

  const distributionInsert = {
    club_id: params.clubId,
    distributable_profit: estimate.distributableProfit.toFixed(2),
    distribution_percentage: estimate.distributionPercentage.toFixed(6),
    total_distribution: estimate.totalDistribution.toFixed(2),
    nav_before_distribution: currentNav.toFixed(6),
    status: 'RECORDED' as const,
  };

  let distributionRow: DistributionRow;
  if (isDevMode) {
    distributionRow = { id: dev.genId('dev-distribution'), created_at: new Date().toISOString(), distribution_date: new Date().toISOString().slice(0, 10), ...distributionInsert };
    dev.distributions.unshift(distributionRow);
  } else {
    const { data: distribution, error: distributionError } = await supabase.from('distributions').insert(distributionInsert).select('*').single();
    distributionRow = requireData(distribution, distributionError, 'computeAndRecordDistribution (insert)');

    const { error: membersInsertError } = await supabase.from('distribution_members').insert(
      estimate.perMember.map((m) => ({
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
  }

  await logAuditEvent({
    clubId: params.clubId,
    userId: params.actingUserId,
    eventType: 'DISTRIBUTION_RECORDED',
    entityType: 'distribution',
    entityId: distributionRow.id,
    eventData: { totalDistribution: distributionRow.total_distribution, cappedByCash: estimate.cappedByCash },
  });

  return distributionRow;
}

// ---------------------------------------------------------------------
// Portfolio valuation — the Manager-facing "Record Valuation" flow.
// ---------------------------------------------------------------------

export interface ValuationPositionPreview {
  assetId: string;
  symbol: string;
  name: string;
  assetClass: AssetRow['asset_class'];
  quantity: Decimal;
  /** Last known price, offered only as a starting point — never silently reused as the new one. */
  lastPrice: Decimal;
}

export interface ValuationPreview {
  positions: ValuationPositionPreview[];
  cash: Decimal;
  totalUnits: Decimal;
  lastValuation: ValuationRow | null;
}

async function getLatestValuationRow(clubId: string): Promise<ValuationRow | null> {
  if (isDevMode) {
    const sorted = [...dev.valuations].sort(
      (a, b) => b.valuation_date.localeCompare(a.valuation_date) || b.created_at.localeCompare(a.created_at)
    );
    return sorted[0] ?? null;
  }
  const { data, error } = await supabase
    .from('valuations')
    .select('*')
    .eq('club_id', clubId)
    .order('valuation_date', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new PortfolioServiceError(`getLatestValuationRow: ${error.message}`);
  return data;
}

/**
 * Keeps the club's CASH position row (the "Cash" line the Portfolio tab
 * shows) equal to the ledger-derived balance — never a stale, separately
 * maintained figure. Called after every transaction (BUY/SELL change it by
 * moving money into/out of a position; DIVIDEND/INTEREST/FEE/TAX change it
 * directly with no offsetting position) and after every valuation, so the
 * positions cache never drifts from the ledger it's a projection of.
 */
async function syncCashPosition(clubId: string): Promise<void> {
  const cash = await getLedgerDerivedCash(clubId);
  const cashAsset = await findOrCreateAsset({ symbol: 'TRY', name: 'Cash (TRY)', assetClass: 'CASH' });

  const positionUpsert = {
    club_id: clubId,
    asset_id: cashAsset.id,
    quantity: cash.toFixed(6),
    average_cost: '1.000000',
    cost_basis: cash.toFixed(2),
    current_price: '1.000000',
    market_value: cash.toFixed(2),
    unrealized_profit_loss: '0.00',
    updated_at: new Date().toISOString(),
  };

  if (isDevMode) {
    const index = dev.positions.findIndex((p) => p.asset_id === cashAsset.id);
    const row: PositionRow = { id: index >= 0 ? dev.positions[index].id : dev.genId('dev-position'), ...positionUpsert };
    if (index >= 0) dev.positions[index] = row;
    else dev.positions.push(row);
    return;
  }

  const { error } = await supabase.from('positions').upsert(positionUpsert, { onConflict: 'club_id,asset_id' });
  if (error) throw new PortfolioServiceError(`syncCashPosition: ${error.message}`);
}

async function getLedgerDerivedCash(clubId: string): Promise<Decimal> {
  const ledger = await getDistributionLedgerSummary(clubId);
  return computeAvailableCash({
    confirmedContributions: ledger.confirmedContributions,
    sellNetProceeds: ledger.sellNetProceeds,
    dividendsReceived: ledger.dividendsReceived,
    interestReceived: ledger.interestReceived,
    buyNetCost: ledger.buyNetCost,
    feesAndTaxesPaid: ledger.feesAndTaxesPaid,
    distributionsAlreadyPaid: ledger.distributionsAlreadyPaid,
  });
}

/**
 * Everything a Manager needs to fill out the Record Valuation form: every
 * currently-held non-cash position to price, the club's actual cash
 * balance (derived from the ledger — not an editable field anywhere in
 * this flow), and the total units a NAV will be divided across.
 */
export async function getValuationPreview(clubId: string): Promise<ValuationPreview> {
  const [positions, cash, memberUnits, lastValuation] = await Promise.all([
    listPositions(clubId),
    getLedgerDerivedCash(clubId),
    getActiveMemberUnits(clubId),
    getLatestValuationRow(clubId),
  ]);

  return {
    positions: positions
      .filter((p) => p.assets.asset_class !== 'CASH')
      .map((p) => ({
        assetId: p.asset_id,
        symbol: p.assets.symbol,
        name: p.assets.name,
        assetClass: p.assets.asset_class,
        quantity: new Decimal(p.quantity),
        lastPrice: new Decimal(p.current_price),
      })),
    cash,
    totalUnits: memberUnits.reduce((sum, m) => sum.add(m.units), new Decimal(0)),
    lastValuation,
  };
}

export interface RecordValuationInput {
  clubId: string;
  entries: { assetId: string; price: string | number }[];
  note?: string;
  actingUserId: string;
}

/**
 * Records an immutable valuation snapshot. Prices every currently-held
 * (non-cash) position — rejecting an incomplete or invalid entry before
 * anything is written, via the domain layer's validateValuationCompleteness
 * — pulls cash from the ledger, and computes total portfolio value and NAV
 * entirely in the domain layer (computePortfolioValuation). There is no
 * parameter anywhere in this path for a hand-typed portfolio total.
 */
export async function recordValuation(input: RecordValuationInput): Promise<{ valuation: ValuationRow; result: PortfolioValuation }> {
  const [positions, cash, memberUnits] = await Promise.all([
    listPositions(input.clubId),
    getLedgerDerivedCash(input.clubId),
    getActiveMemberUnits(input.clubId),
  ]);

  const nonCashPositions: ExistingPosition[] = positions
    .filter((p) => p.assets.asset_class !== 'CASH')
    .map((p) => ({ assetId: p.asset_id, quantity: p.quantity }));
  const entries: ValuationEntry[] = input.entries.map((e) => ({ assetId: e.assetId, price: e.price }));
  const totalUnits = memberUnits.reduce((sum, m) => sum.add(m.units), new Decimal(0));

  // Throws ValuationEngineError — propagated as-is — if any held position
  // lacks a price, a price is negative, or an unheld asset was priced.
  // Nothing below runs until a complete, valid valuation has been computed.
  const result = computePortfolioValuation(nonCashPositions, entries, cash, totalUnits);

  const valuationInsert = {
    club_id: input.clubId,
    valuation_date: new Date().toISOString().slice(0, 10),
    portfolio_value: result.totalPortfolioValue.toFixed(2),
    total_units: result.totalUnits.toFixed(6),
    nav: result.nav.toFixed(6),
    cash_value: result.cash.toFixed(2),
    note: input.note ?? null,
  };

  let valuationRow: ValuationRow;
  if (isDevMode) {
    valuationRow = { id: dev.genId('dev-valuation'), created_at: new Date().toISOString(), created_by: input.actingUserId, ...valuationInsert };
    dev.valuations.push(valuationRow);
  } else {
    const { data, error } = await supabase
      .from('valuations')
      .insert({ ...valuationInsert, created_by: input.actingUserId })
      .select('*')
      .single();
    valuationRow = requireData(data, error, 'recordValuation (insert)');
  }

  // Keep the positions cache in step with the valuation just recorded, via
  // the same domain P/L function recordTransaction uses — never hand-set.
  for (const valued of result.positions) {
    const existing = positions.find((p) => p.asset_id === valued.assetId);
    if (!existing) continue;
    const { unrealizedProfitLoss } = computeUnrealizedPL(valued.quantity, valued.price, existing.cost_basis);
    const positionUpdate = {
      current_price: valued.price.toFixed(6),
      market_value: valued.marketValue.toFixed(2),
      unrealized_profit_loss: unrealizedProfitLoss.toFixed(2),
      updated_at: new Date().toISOString(),
    };
    if (isDevMode) {
      const idx = dev.positions.findIndex((p) => p.asset_id === valued.assetId);
      if (idx >= 0) dev.positions[idx] = { ...dev.positions[idx], ...positionUpdate };
    } else {
      const { error } = await supabase.from('positions').update(positionUpdate).eq('club_id', input.clubId).eq('asset_id', valued.assetId);
      if (error) throw new PortfolioServiceError(`recordValuation (position update): ${error.message}`);
    }
  }

  // A valuation doesn't itself move cash, but this is a reliable moment to
  // correct any prior drift between the cached CASH row and the ledger.
  await syncCashPosition(input.clubId);

  await logAuditEvent({
    clubId: input.clubId,
    userId: input.actingUserId,
    eventType: 'VALUATION_RECORDED',
    entityType: 'valuation',
    entityId: valuationRow.id,
    eventData: { portfolioValue: valuationRow.portfolio_value, nav: valuationRow.nav },
  });

  return { valuation: valuationRow, result };
}

// ---------------------------------------------------------------------
// Position cache reconciliation — a deterministic rebuild from the ledger,
// for recovery if the incrementally-maintained cache in recordTransaction
// ever drifts (e.g. a partial write left it inconsistent). Positions are
// documented as a derived cache of the transaction ledger (spec /
// 20260101000003_financial_tables.sql); this is what makes that true in
// practice, not just in a comment.
// ---------------------------------------------------------------------
export async function rebuildPositionsCache(clubId: string): Promise<void> {
  const transactions = isDevMode ? (dev.transactions as TransactionRow[]) : await fetchAllTransactions(clubId);
  const ledgerTransactions: LedgerTransaction[] = transactions.map((t) => ({
    assetId: t.asset_id,
    transactionType: t.transaction_type,
    transactionDate: t.transaction_date,
    createdAt: t.created_at,
    quantity: t.quantity,
    unitPrice: t.unit_price,
    commission: t.commission,
    tax: t.tax,
    otherFees: t.other_fees,
  }));

  const projected = rebuildPositionsFromLedger(ledgerTransactions);
  const existingPositions = await listPositions(clubId);

  for (const [assetId, proj] of projected) {
    const existing = existingPositions.find((p) => p.asset_id === assetId);
    const currentPrice = existing ? new Decimal(existing.current_price) : new Decimal(0);
    const marketValue = proj.quantity.mul(currentPrice);
    const positionUpsert = {
      club_id: clubId,
      asset_id: assetId,
      quantity: proj.quantity.toFixed(6),
      average_cost: proj.averageCost.toFixed(6),
      cost_basis: proj.costBasis.toFixed(2),
      current_price: currentPrice.toFixed(6),
      market_value: marketValue.toFixed(2),
      unrealized_profit_loss: marketValue.sub(proj.costBasis).toFixed(2),
      updated_at: new Date().toISOString(),
    };

    if (isDevMode) {
      const index = dev.positions.findIndex((p) => p.asset_id === assetId);
      const row: PositionRow = { id: index >= 0 ? dev.positions[index].id : dev.genId('dev-position'), ...positionUpsert };
      if (index >= 0) dev.positions[index] = row;
      else dev.positions.push(row);
    } else {
      const { error } = await supabase.from('positions').upsert(positionUpsert, { onConflict: 'club_id,asset_id' });
      if (error) throw new PortfolioServiceError(`rebuildPositionsCache: ${error.message}`);
    }
  }

  await syncCashPosition(clubId);
}
