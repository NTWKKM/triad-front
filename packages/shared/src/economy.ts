import type { GameConfig, RaceId } from './types.js';

export interface IncomeInput {
  mineCount: number;
  race: RaceId;
  controlsCenter: boolean;
  ownBaseHpPct: number;
  enemyBaseHpPct: number;
}

export interface IncomeResult {
  amount: number;
  comebackActive: boolean;
  comebackMultiplier: number;
}

/**
 * Mine cost for the nth mine (0-indexed): round(150 * 1.35^n)
 */
export function getMineCost(existingMineCount: number, config: GameConfig): number {
  const n = Math.max(0, existingMineCount);
  return Math.round(config.economy.mineBaseCost * Math.pow(config.economy.mineCostGrowth, n));
}

/**
 * Comeback: if own base HP% is at least 25 percentage points lower than enemy base HP%, x1.2.
 */
export function getComebackMultiplier(
  ownBaseHpPct: number,
  enemyBaseHpPct: number,
  config: GameConfig
): number {
  const diff = enemyBaseHpPct - ownBaseHpPct;
  // Tiny epsilon avoids IEEE-754 boundary drift like 0.24999999999999994 vs 0.25
  if (diff + 1e-9 >= config.economy.comebackHpDiffThreshold) {
    return config.economy.comebackMultiplier;
  }
  return 1;
}

/**
 * Income every 5 seconds:
 * income = (50 + 15 * mineCount * raceMineBonus + (controlsCenter ? 20 : 0)) * comebackMultiplier
 */
export function calculateIncome(input: IncomeInput, config: GameConfig): IncomeResult {
  const raceCfg = config.races[input.race];
  const mineBonus = raceCfg.mineIncomeMultiplier;
  const comebackMultiplier = getComebackMultiplier(
    input.ownBaseHpPct,
    input.enemyBaseHpPct,
    config
  );
  const basePart =
    config.economy.baseIncome +
    config.economy.mineIncome * input.mineCount * mineBonus +
    (input.controlsCenter ? config.economy.centerControlBonus : 0);

  return {
    amount: Math.round(basePart * comebackMultiplier),
    comebackActive: comebackMultiplier > 1,
    comebackMultiplier,
  };
}

/**
 * Selling a building refunds 60% of total invested gold.
 */
export function getSellRefund(investedGold: number, config: GameConfig): number {
  return Math.round(investedGold * config.economy.sellRefundRatio);
}
