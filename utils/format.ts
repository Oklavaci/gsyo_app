import { Decimal, DecimalInput } from '../domain/decimal';

const tryFormatter = new Intl.NumberFormat('tr-TR', {
  style: 'currency',
  currency: 'TRY',
  maximumFractionDigits: 0,
});

const tryFormatterWithCents = new Intl.NumberFormat('tr-TR', {
  style: 'currency',
  currency: 'TRY',
  maximumFractionDigits: 2,
});

export function formatTRY(value: DecimalInput, options?: { withCents?: boolean }): string {
  const num = new Decimal(value).toNumber();
  return options?.withCents ? tryFormatterWithCents.format(num) : tryFormatter.format(num);
}

/** Formats a 0..1 fraction as a signed/unsigned percentage string, e.g. 0.187 -> "+18.7%". */
export function formatPercent(fraction: DecimalInput, options?: { signed?: boolean; decimals?: number }): string {
  const decimals = options?.decimals ?? 1;
  const value = new Decimal(fraction).mul(100);
  const sign = options?.signed && value.gte(0) ? '+' : '';
  return `${sign}${value.toFixed(decimals)}%`;
}

/** Formats a signed TRY amount, e.g. "+₺108,200". */
export function formatSignedTRY(value: DecimalInput): string {
  const d = new Decimal(value);
  const sign = d.gte(0) ? '+' : '';
  return `${sign}${formatTRY(d)}`;
}

/** Formats an ISO date (YYYY-MM-DD) as e.g. "8 Sep 2026". */
export function formatDate(isoDate: string): string {
  return new Date(`${isoDate}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function formatMonthsAsDuration(months: number): string {
  if (months < 1) return 'Less than a month';
  if (months === 1) return '1 month';
  if (months < 12) return `${months} months`;
  const years = Math.floor(months / 12);
  const remaining = months % 12;
  const yearsLabel = years === 1 ? '1 year' : `${years} years`;
  if (remaining === 0) return yearsLabel;
  return `${yearsLabel} ${remaining} mo`;
}
