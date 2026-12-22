import type { ArmorType, DamageType, GameConfig } from './types.js';
import type { SeededRng } from './rng.js';

export interface DamageInput {
  atk: number;
  damageType: DamageType;
  armor: number;
  armorType: ArmorType;
  /** Additive attack percent buffs (e.g. [0.2, 0.3] -> +50% => x1.5). */
  atkBuffs?: number[];
  /** Additive damage multiplier buffs of the same category (e.g. Mana Storm +0.5). */
  damageBuffs?: number[];
  /** Additive flat armor modifiers. */
  armorFlatBuffs?: number[];
  /** Additive crit chance bonus (e.g. 0.12 for +12%). */
  critChanceBonus?: number;
  /** If true, skips crit and variance (useful for deterministic expected-value checks). */
  noRandomness?: boolean;
}

export interface DamageResult {
  damage: number;
  isCrit: boolean;
  typeMultiplier: number;
  variance: number;
}

export function sumAdditiveBuffs(buffs?: number[]): number {
  if (!buffs || buffs.length === 0) return 0;
  let total = 0;
  for (let i = 0; i < buffs.length; i++) {
    total += buffs[i] ?? 0;
  }
  return total;
}

/**
 * Formula:
 * damage = max(1, round(ATK * typeMultiplier * 100 / (100 + armor) * crit * variance))
 * Same-type buffs are summed before multiplying.
 */
export function calculateDamage(
  input: DamageInput,
  config: GameConfig,
  rng?: SeededRng
): DamageResult {
  const effectiveAtk = input.atk * (1 + sumAdditiveBuffs(input.atkBuffs));
  const damageBuffFactor = 1 + sumAdditiveBuffs(input.damageBuffs);
  const effectiveArmor = Math.max(0, input.armor + sumAdditiveBuffs(input.armorFlatBuffs));

  const typeMultiplier = config.combat.damageMatrix[input.damageType][input.armorType];
  const armorMitigation = config.combat.armorScale / (config.combat.armorScale + effectiveArmor);

  let isCrit = false;
  let critFactor = 1;
  let variance = 1;

  if (!input.noRandomness && rng) {
    const effectiveCritChance = Math.min(
      1,
      Math.max(0, config.combat.critChance + (input.critChanceBonus ?? 0))
    );
    isCrit = rng.chance(effectiveCritChance);
    critFactor = isCrit ? config.combat.critMultiplier : 1;
    variance = rng.nextRange(config.combat.varianceMin, config.combat.varianceMax);
  }

  const raw =
    effectiveAtk * damageBuffFactor * typeMultiplier * armorMitigation * critFactor * variance;
  const damage = Math.max(config.combat.minDamage, Math.round(raw));

  return {
    damage,
    isCrit,
    typeMultiplier,
    variance,
  };
}
