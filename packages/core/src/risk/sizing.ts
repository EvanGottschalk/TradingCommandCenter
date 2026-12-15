// Position sizing: how much to buy (or sell short) so that hitting the stop loses a set share of
// the account, plus R-multiple targets and a liquidation check for leveraged perps.

import { SIZER, type TradeSide } from '@tcc/config/risk';

/** Stop `multiple` ATRs away from entry, on the losing side. */
export function stopFromAtr(entry: number, atr: number, multiple: number, side: TradeSide): number {
  return side === 'long' ? entry - multiple * atr : entry + multiple * atr;
}

/** Stop `percent`% away from entry, on the losing side. */
export function stopFromPercent(entry: number, percent: number, side: TradeSide): number {
  return side === 'long' ? entry * (1 - percent / 100) : entry * (1 + percent / 100);
}

/**
 * Liquidation price of an isolated-margin, linear (USDT-margined) perp:
 * long ≈ entry × (1 − 1/L + mmr), short ≈ entry × (1 + 1/L − mmr). Null without leverage (L ≤ 1).
 * Ignores fees, funding and tiered maintenance margin, so a real exchange liquidates slightly
 * earlier.
 */
export function liquidationPrice(
  entry: number,
  leverage: number,
  side: TradeSide,
  maintenanceMargin: number = SIZER.maintenanceMargin,
): number | null {
  if (!(leverage > 1)) return null;
  return side === 'long'
    ? entry * (1 - 1 / leverage + maintenanceMargin)
    : entry * (1 + 1 / leverage - maintenanceMargin);
}

export interface SizingInput {
  account: number;
  riskPct: number; // % of the account lost at the stop
  entry: number;
  stop: number;
  side: TradeSide;
  leverage: number;
  rTargets?: readonly number[];
  maintenanceMargin?: number;
}

export type SizingResult =
  | { ok: false; reason: 'invalidInput' | 'stopWrongSide' }
  | {
      ok: true;
      riskAmount: number; // Account currency lost at the stop
      stopDistance: number; // Price units
      stopDistancePct: number; // % of entry
      quantity: number; // Units of the asset
      notional: number; // quantity × entry
      margin: number; // notional / leverage
      /** notional / account: the exposure the trade takes, whatever leverage is set. */
      effectiveLeverage: number;
      /** The margin needed is more than the account holds. */
      exceedsAccount: boolean;
      targets: { r: number; price: number; gain: number }[];
      liquidation: number | null;
      /** The stop is at or beyond the liquidation price: you'd be liquidated before stopping out. */
      stopBeyondLiquidation: boolean;
    };

export function positionSize(input: SizingInput): SizingResult {
  const { account, riskPct, entry, stop, side, leverage } = input;
  const finite = [account, riskPct, entry, stop, leverage].every(Number.isFinite);
  if (!finite || account <= 0 || riskPct <= 0 || entry <= 0 || stop <= 0 || leverage < 1) {
    return { ok: false, reason: 'invalidInput' };
  }
  const stopDistance = side === 'long' ? entry - stop : stop - entry;
  if (stopDistance <= 0) return { ok: false, reason: 'stopWrongSide' };
  const riskAmount = (account * riskPct) / 100;
  const quantity = riskAmount / stopDistance;
  const notional = quantity * entry;
  const margin = notional / leverage;
  const liquidation = liquidationPrice(entry, leverage, side, input.maintenanceMargin);
  const targets = (input.rTargets ?? SIZER.rTargets)
    .map((r) => {
      const price = side === 'long' ? entry + r * stopDistance : entry - r * stopDistance;
      return { r, price, gain: r * riskAmount };
    })
    .filter((t) => t.price > 0);
  return {
    ok: true,
    riskAmount,
    stopDistance,
    stopDistancePct: (stopDistance / entry) * 100,
    quantity,
    notional,
    margin,
    effectiveLeverage: notional / account,
    exceedsAccount: margin > account,
    targets,
    liquidation,
    stopBeyondLiquidation:
      liquidation !== null && (side === 'long' ? stop <= liquidation : stop >= liquidation),
  };
}
