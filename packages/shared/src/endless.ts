import type { SeededRng } from './rng.js';
import type {
  EndlessPersonality,
  EndlessState,
  GameConfig,
  GameState,
  SimEvent,
  UnitState,
  UnitType,
} from './types.js';

export const ENDLESS_PERSONALITIES: readonly EndlessPersonality[] = ['balanced', 'rush', 'turtle'];

export interface PlayerCompositionSummary {
  lightScore: number;
  heavyScore: number;
  towerCount: number;
  totalScore: number;
}

export interface WaveMultipliers {
  hpMultiplier: number;
  atkMultiplier: number;
  waveInterval: number;
}

export function createEndlessState(
  config: GameConfig,
  rng: SeededRng,
  initialPersonality?: EndlessPersonality
): EndlessState {
  const personality =
    initialPersonality ?? ENDLESS_PERSONALITIES[rng.nextInt(0, ENDLESS_PERSONALITIES.length - 1)]!;
  return {
    waveNumber: 0,
    wavesCleared: 0,
    waveTimer: config.endless.firstWaveDelaySeconds,
    waveInterval: config.endless.firstWaveDelaySeconds,
    personality,
    activeWaveUnitIds: [],
    waveClearedFlag: true,
    hpMultiplier: 1,
    atkMultiplier: 1,
    score: 0,
  };
}

export function computeWaveMultipliers(
  waveNumber: number,
  personality: EndlessPersonality,
  config: GameConfig
): WaveMultipliers {
  const pCfg = config.endless.personalities[personality];
  const exponent = Math.max(0, waveNumber - 1);
  const hpMultiplier = Number(
    (Math.pow(config.endless.hpGrowthFactor, exponent) * pCfg.hpMultiplier).toFixed(4)
  );
  const atkMultiplier = Number(
    (Math.pow(config.endless.atkGrowthFactor, exponent) * pCfg.atkMultiplier).toFixed(4)
  );
  const rawInterval = Math.max(
    config.endless.minWaveIntervalSeconds,
    config.endless.waveIntervalSeconds - exponent * config.endless.waveIntervalDecayPerWave
  );
  const waveInterval = Number(
    Math.max(config.endless.minWaveIntervalSeconds * 0.8, rawInterval * pCfg.intervalMultiplier).toFixed(2)
  );
  return { hpMultiplier, atkMultiplier, waveInterval };
}

export function analyzePlayerComposition(
  state: GameState,
  config: GameConfig
): PlayerCompositionSummary {
  let lightScore = 0;
  let heavyScore = 0;

  for (const u of state.units) {
    if (u.side !== 'left' || u.hp <= 0) continue;
    if (u.armorType === 'Light') lightScore += 1;
    else if (u.armorType === 'Heavy') heavyScore += 1;
  }

  const left = state.players.left;
  for (const b of left.buildings) {
    const bCfg = config.buildings[b.type];
    if (bCfg.kind !== 'spawner') continue;
    const unitType =
      b.type === 'special' ? config.races[left.race].specialUnitType : bCfg.unitType;
    if (!unitType) continue;
    const armorType = config.units[unitType].armorType;
    if (armorType === 'Light') lightScore += 1.5;
    else if (armorType === 'Heavy') heavyScore += 1.5;
  }

  const towerCount = state.towers.filter((t) => t.side === 'left' && t.hp > 0).length;
  const totalScore = lightScore + heavyScore + towerCount * 1.5;
  return { lightScore, heavyScore, towerCount, totalScore };
}

type WaveRole = 'melee' | 'ranged' | 'tank' | 'siege' | 'special';

const ROLE_BUDGET_COST: Record<WaveRole, number> = {
  melee: 1,
  ranged: 1,
  tank: 2,
  siege: 2,
  special: 3,
};

export function getWaveRoleWeights(
  waveNumber: number,
  personality: EndlessPersonality,
  state: GameState,
  config: GameConfig
): Record<WaveRole, number> {
  const eCfg = config.endless;
  const base = eCfg.personalities[personality].unitWeights;
  const weights: Record<WaveRole, number> = {
    melee: base.melee,
    ranged: base.ranged,
    tank: waveNumber >= eCfg.tankUnlockWave ? base.tank : 0,
    siege: waveNumber >= eCfg.siegeUnlockWave ? base.siege : 0,
    special: waveNumber >= eCfg.specialUnlockWave ? base.special : 0,
  };

  const comp = analyzePlayerComposition(state, config);
  if (comp.totalScore > 0) {
    const cw = eCfg.counterPickWeight;
    const lightRatio = comp.lightScore / comp.totalScore;
    const heavyRatio = comp.heavyScore / comp.totalScore;

    // Pierce (1.5x vs Light) counters Light-heavy player armies
    if (lightRatio > 0.45) {
      weights.ranged *= 1 + cw * 1.6;
    }
    // Tank frontline + Magic/Splash special counter Heavy-heavy player armies
    if (heavyRatio > 0.35) {
      if (weights.tank > 0) weights.tank *= 1 + cw * 0.8;
      if (weights.special > 0) weights.special *= 1 + cw * 1.4;
      weights.melee *= 1 + cw * 0.3;
    }
    // Siege (2.0x vs Fortified) counters player Defense Towers
    if (comp.towerCount > 0 && weights.siege > 0) {
      weights.siege *= 1 + cw * (1.2 + Math.min(2, comp.towerCount) * 0.5);
    }
  }

  return weights;
}

export function buildWaveComposition(
  waveNumber: number,
  personality: EndlessPersonality,
  state: GameState,
  config: GameConfig,
  rng: SeededRng
): UnitType[] {
  const eCfg = config.endless;
  const pCfg = eCfg.personalities[personality];
  const weights = getWaveRoleWeights(waveNumber, personality, state, config);
  const specialUnitType = config.races[state.players.right.race].specialUnitType;

  let remainingBudget = Math.max(
    2,
    Math.round((eCfg.baseBudget + (waveNumber - 1) * eCfg.budgetPerWave) * pCfg.budgetMultiplier)
  );
  const roles: WaveRole[] = ['melee', 'ranged', 'tank', 'siege', 'special'];
  const result: UnitType[] = [];

  while (remainingBudget > 0 && result.length < eCfg.maxUnitsPerWave) {
    let totalWeight = 0;
    for (const role of roles) {
      if (weights[role] > 0 && ROLE_BUDGET_COST[role] <= remainingBudget) {
        totalWeight += weights[role];
      }
    }
    if (totalWeight <= 0) break;

    let roll = rng.nextFloat() * totalWeight;
    let picked: WaveRole = 'melee';
    for (const role of roles) {
      if (weights[role] <= 0 || ROLE_BUDGET_COST[role] > remainingBudget) continue;
      roll -= weights[role];
      if (roll <= 0) {
        picked = role;
        break;
      }
    }

    remainingBudget -= ROLE_BUDGET_COST[picked];
    result.push(picked === 'special' ? specialUnitType : picked);
  }

  return result;
}

export function calculateEndlessScore(state: GameState): number {
  if (!state.endless) return 0;
  return state.endless.wavesCleared * 100 + state.players.left.kills * 10 + Math.floor(state.elapsedSeconds);
}

export function stepEndlessDirector(
  state: GameState,
  dt: number,
  config: GameConfig,
  rng: SeededRng,
  spawnWaveUnit: (unitType: UnitType, hpMultiplier: number, atkMultiplier: number) => UnitState | null,
  events: SimEvent[]
): void {
  const endless = state.endless;
  if (!endless) return;

  // Prune dead units from active wave tracker and detect wave clear
  if (endless.waveNumber > 0 && !endless.waveClearedFlag) {
    const aliveRightIds = new Set<number>();
    for (const u of state.units) {
      if (u.side === 'right' && u.hp > 0) {
        aliveRightIds.add(u.id);
      }
    }
    endless.activeWaveUnitIds = endless.activeWaveUnitIds.filter((id) => aliveRightIds.has(id));

    if (endless.activeWaveUnitIds.length === 0 && aliveRightIds.size === 0) {
      endless.waveClearedFlag = true;
      endless.wavesCleared += 1;
      const bonusGold =
        config.endless.clearBonusGoldBase + endless.waveNumber * config.endless.clearBonusGoldPerWave;
      state.players.left.gold += bonusGold;
      events.push({
        type: 'wave_cleared',
        waveNumber: endless.waveNumber,
        bonusGold,
      });
      if (endless.waveTimer > config.endless.clearFastForwardSeconds) {
        endless.waveTimer = config.endless.clearFastForwardSeconds;
      }
    }
  }

  // Countdown to next wave
  endless.waveTimer -= dt;
  if (endless.waveTimer <= 1e-9) {
    endless.waveNumber += 1;

    const switchEvery = config.endless.personalitySwitchEveryWaves;
    if (
      switchEvery > 0 &&
      endless.waveNumber > 1 &&
      (endless.waveNumber - 1) % switchEvery === 0
    ) {
      const candidates = ENDLESS_PERSONALITIES.filter((p) => p !== endless.personality);
      endless.personality = candidates[rng.nextInt(0, candidates.length - 1)]!;
    }

    const mults = computeWaveMultipliers(endless.waveNumber, endless.personality, config);
    endless.hpMultiplier = mults.hpMultiplier;
    endless.atkMultiplier = mults.atkMultiplier;
    endless.waveInterval = mults.waveInterval;
    endless.waveTimer = mults.waveInterval;
    endless.waveClearedFlag = false;

    const composition = buildWaveComposition(
      endless.waveNumber,
      endless.personality,
      state,
      config,
      rng
    );

    let spawnedCount = 0;
    for (const unitType of composition) {
      const unit = spawnWaveUnit(unitType, mults.hpMultiplier, mults.atkMultiplier);
      if (!unit) break;
      endless.activeWaveUnitIds.push(unit.id);
      spawnedCount += 1;
    }

    events.push({
      type: 'wave_started',
      waveNumber: endless.waveNumber,
      personality: endless.personality,
      unitCount: spawnedCount,
      hpMultiplier: mults.hpMultiplier,
      atkMultiplier: mults.atkMultiplier,
    });
  }

  endless.score = calculateEndlessScore(state);
}
