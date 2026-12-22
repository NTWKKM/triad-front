import { describe, expect, it } from 'vitest';
import { calculateDamage } from '../combat.js';
import { DEFAULT_GAME_CONFIG } from '../config.js';
import { SeededRng } from '../rng.js';

describe('calculateDamage', () => {
  it('matches the spec example: Ranged vs Melee = 41 (no crit/variance)', () => {
    const ranged = DEFAULT_GAME_CONFIG.units.ranged;
    const melee = DEFAULT_GAME_CONFIG.units.melee;

    const result = calculateDamage(
      {
        atk: ranged.atk,
        damageType: ranged.damageType,
        armor: melee.armor,
        armorType: melee.armorType,
        noRandomness: true,
      },
      DEFAULT_GAME_CONFIG
    );

    // 30 * 1.5 * 100 / 110 = 40.909... -> 41
    expect(result.damage).toBe(41);
    expect(result.typeMultiplier).toBe(1.5);
    expect(result.isCrit).toBe(false);
  });

  it('matches the spec example: Ranged vs Tank = 16 (no crit/variance)', () => {
    const ranged = DEFAULT_GAME_CONFIG.units.ranged;
    const tank = DEFAULT_GAME_CONFIG.units.tank;

    const result = calculateDamage(
      {
        atk: ranged.atk,
        damageType: ranged.damageType,
        armor: tank.armor,
        armorType: tank.armorType,
        noRandomness: true,
      },
      DEFAULT_GAME_CONFIG
    );

    // 30 * 0.75 * 100 / 140 = 16.071... -> 16
    expect(result.damage).toBe(16);
    expect(result.typeMultiplier).toBe(0.75);
  });

  it('sums same-type buffs before multiplying', () => {
    // Base ATK 100, two +20% ATK buffs -> 100 * (1 + 0.2 + 0.2) = 140 (NOT 100 * 1.2 * 1.2 = 144)
    const result = calculateDamage(
      {
        atk: 100,
        damageType: 'Physical',
        armor: 0,
        armorType: 'Light',
        atkBuffs: [0.2, 0.2],
        noRandomness: true,
      },
      DEFAULT_GAME_CONFIG
    );
    expect(result.damage).toBe(140);
  });

  it('applies Siege x2.0 bonus against Fortified base with armor 20', () => {
    const siege = DEFAULT_GAME_CONFIG.units.siege;
    const result = calculateDamage(
      {
        atk: siege.atk,
        damageType: siege.damageType,
        armor: DEFAULT_GAME_CONFIG.base.armor,
        armorType: DEFAULT_GAME_CONFIG.base.armorType,
        noRandomness: true,
      },
      DEFAULT_GAME_CONFIG
    );
    // 70 * 2.0 * 100 / 120 = 116.666 -> 117
    expect(result.damage).toBe(117);
  });

  it('never deals less than minDamage (1)', () => {
    const result = calculateDamage(
      {
        atk: 1,
        damageType: 'Pierce',
        armor: 5000,
        armorType: 'Fortified',
        noRandomness: true,
      },
      DEFAULT_GAME_CONFIG
    );
    expect(result.damage).toBe(1);
  });

  it('applies seeded crit (10% x1.5) and variance (0.90 to 1.10) deterministically', () => {
    const rngA = new SeededRng(777);
    const rngB = new SeededRng(777);
    let critCount = 0;

    for (let i = 0; i < 500; i++) {
      const a = calculateDamage(
        { atk: 100, damageType: 'Physical', armor: 0, armorType: 'Light' },
        DEFAULT_GAME_CONFIG,
        rngA
      );
      const b = calculateDamage(
        { atk: 100, damageType: 'Physical', armor: 0, armorType: 'Light' },
        DEFAULT_GAME_CONFIG,
        rngB
      );
      expect(a).toEqual(b);
      expect(a.variance).toBeGreaterThanOrEqual(0.9);
      expect(a.variance).toBeLessThan(1.1);
      if (a.isCrit) {
        critCount++;
        expect(a.damage).toBeGreaterThanOrEqual(135);
        expect(a.damage).toBeLessThanOrEqual(165);
      } else {
        expect(a.damage).toBeGreaterThanOrEqual(90);
        expect(a.damage).toBeLessThanOrEqual(110);
      }
    }

    // With 500 rolls at 10% crit, expect roughly 30..75 crits
    expect(critCount).toBeGreaterThan(25);
    expect(critCount).toBeLessThan(80);
  });
});
