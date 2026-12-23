import type { BattleState } from './types';

/**
 * Deterministic 32-bit Mulberry32 PRNG with explicit serializable state.
 * Pure integer arithmetic — identical across all JS runtimes and OSes.
 */
export class SeededRng {
  private state: number;

  constructor(seedOrState: number) {
    this.state = seedOrState >>> 0;
  }

  getState(): number {
    return this.state >>> 0;
  }

  nextUint32(): number {
    let t = (this.state = (this.state + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return (t ^ (t >>> 14)) >>> 0;
  }

  /** Returns deterministic integer in [0, maxExclusive - 1] */
  nextInt(maxExclusive: number): number {
    if (maxExclusive <= 1) return 0;
    return this.nextUint32() % maxExclusive;
  }

  pick<T>(items: readonly T[]): T {
    return items[this.nextInt(items.length)];
  }
}

/**
 * Canonical deterministic JSON serialization (sorted object keys)
 * + FNV-1a 32-bit hex hash for M1 determinism verification.
 */
export function canonicalStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return '[' + value.map(canonicalStringify).join(',') + ']';
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj)
    .filter((k) => obj[k] !== undefined)
    .sort();
  return '{' + keys.map((k) => JSON.stringify(k) + ':' + canonicalStringify(obj[k])).join(',') + '}';
}

export function fnv1aHash(str: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

/**
 * Computes a deterministic state hash ignoring transient undo-stack JSON strings
 * (while keeping gameplay-relevant undo availability, RNG state, tiles, units, and enemy order).
 */
export function hashBattleState(state: BattleState): string {
  const unitIds = Object.keys(state.units)
    .map(Number)
    .sort((a, b) => a - b);
  const canonicalUnits = unitIds.map((id) => state.units[id]);
  const payload = {
    gridSize: state.gridSize,
    themeId: state.themeId,
    missionId: state.missionId,
    turnNumber: state.turnNumber,
    maxTurns: state.maxTurns,
    phase: state.phase,
    integrity: state.integrity,
    maxIntegrity: state.maxIntegrity,
    tiles: state.tiles,
    units: canonicalUnits,
    nextEntityId: state.nextEntityId,
    enemyOrder: state.enemyOrder,
    envTelegraphs: state.envTelegraphs,
    rngSeed: state.rngSeed,
    rngState: state.rngState,
    resetTurnUsed: state.resetTurnUsed,
    enemiesKilled: state.enemiesKilled,
    envKills: state.envKills,
    playerUnitsDisabled: state.playerUnitsDisabled,
    damageToIntegrity: state.damageToIntegrity,
    difficulty: state.difficulty,
    bumpBonusDamage: state.bumpBonusDamage,
    bonusObjective: state.bonusObjective,
    activeRemnants: state.activeRemnants,
    collectedRemnants: state.collectedRemnants,
    censerTriggered: state.censerTriggered,
  };
  return fnv1aHash(canonicalStringify(payload));
}
