// eslint-disable-next-line import/no-named-as-default -- re-exported deliberately under the same name; every domain/service file imports it as `{ Decimal }`.
import Decimal from 'decimal.js';

/**
 * All financial math in this app must go through Decimal, never native
 * number arithmetic. Config below matches typical monetary precision needs:
 * enough places for unit/NAV math (which can compound rounding errors),
 * rounded down toward the safe side by default.
 */
Decimal.set({ precision: 28, rounding: Decimal.ROUND_HALF_UP });

export { Decimal };

export type DecimalInput = Decimal.Value;

/** Round to 2 decimal places — use for values displayed/stored as currency (TRY). */
export function toMoney(value: DecimalInput): Decimal {
  return new Decimal(value).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
}

/** Round to 6 decimal places — use for unit counts and NAV, which need finer precision than currency. */
export function toUnits(value: DecimalInput): Decimal {
  return new Decimal(value).toDecimalPlaces(6, Decimal.ROUND_HALF_UP);
}

/** Round to 4 decimal places — use for ratios/percentages expressed as fractions (0..1). */
export function toRatio(value: DecimalInput): Decimal {
  return new Decimal(value).toDecimalPlaces(6, Decimal.ROUND_HALF_UP);
}

export function isPositive(value: DecimalInput): boolean {
  return new Decimal(value).gt(0);
}

export function isZeroOrNegative(value: DecimalInput): boolean {
  return new Decimal(value).lte(0);
}
