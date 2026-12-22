import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG } from '../config.js';
import {
  calculateIncome,
  getComebackMultiplier,
  getMineCost,
  getSellRefund,
} from '../economy.js';

describe('economy formulas', () => {
  it('computes escalating mine costs: round(150 * 1.35^n)', () => {
    expect(getMineCost(0, DEFAULT_GAME_CONFIG)).toBe(150);
    expect(getMineCost(1, DEFAULT_GAME_CONFIG)).toBe(203); // 202.5 -> 203
    expect(getMineCost(2, DEFAULT_GAME_CONFIG)).toBe(273); // 273.375 -> 273
    expect(getMineCost(3, DEFAULT_GAME_CONFIG)).toBe(369); // 369.056 -> 369
  });

  it('computes base income, mine income with race bonus, and center control bonus', () => {
    // Base only
    expect(
      calculateIncome(
        { mineCount: 0, race: 'swarm', controlsCenter: false, ownBaseHpPct: 1, enemyBaseHpPct: 1 },
        DEFAULT_GAME_CONFIG
      ).amount
    ).toBe(50);

    // 2 mines, Human (+15% mine bonus): 50 + 15 * 2 * 1.15 = 84.5 -> 85
    expect(
      calculateIncome(
        { mineCount: 2, race: 'human', controlsCenter: false, ownBaseHpPct: 1, enemyBaseHpPct: 1 },
        DEFAULT_GAME_CONFIG
      ).amount
    ).toBe(85);

    // 2 mines, Swarm + center control: 50 + 30 + 20 = 100
    expect(
      calculateIncome(
        { mineCount: 2, race: 'swarm', controlsCenter: true, ownBaseHpPct: 1, enemyBaseHpPct: 1 },
        DEFAULT_GAME_CONFIG
      ).amount
    ).toBe(100);
  });

  it('activates comeback x1.2 when base HP% is >= 25 percentage points behind', () => {
    expect(getComebackMultiplier(0.75, 1.0, DEFAULT_GAME_CONFIG)).toBe(1.2);
    expect(getComebackMultiplier(0.4, 0.8, DEFAULT_GAME_CONFIG)).toBe(1.2);
    expect(getComebackMultiplier(0.76, 1.0, DEFAULT_GAME_CONFIG)).toBe(1.0);
    expect(getComebackMultiplier(1.0, 0.5, DEFAULT_GAME_CONFIG)).toBe(1.0);

    const res = calculateIncome(
      { mineCount: 2, race: 'mech', controlsCenter: true, ownBaseHpPct: 0.5, enemyBaseHpPct: 0.8 },
      DEFAULT_GAME_CONFIG
    );
    // (50 + 30 + 20) * 1.2 = 120
    expect(res.comebackActive).toBe(true);
    expect(res.amount).toBe(120);
  });

  it('refunds 60% of invested gold on sell', () => {
    expect(getSellRefund(100, DEFAULT_GAME_CONFIG)).toBe(60);
    expect(getSellRefund(130, DEFAULT_GAME_CONFIG)).toBe(78);
    expect(getSellRefund(150, DEFAULT_GAME_CONFIG)).toBe(90);
  });
});
