import {
  AncientRemnantId,
  BattleMutatorId,
  BattleState,
  BonusObjectiveKind,
  CareerProfile,
  Difficulty,
  GameMode,
  MapArchetype,
  MissionNode,
  RunState,
  SquadId,
  SquadUnitSave,
  ThemeId,
  TileState,
  UnitState,
} from './types';
import {
  ALL_MAP_ARCHETYPES,
  ANCIENT_REMNANTS,
  BIOMES,
  ENEMY_DEFS,
  PLAYER_UNIT_DEFS,
  REWARD_WEAPON_POOL,
  SECTOR_THEME_ORDER,
  SQUAD_DEFS,
  STARTER_UNLOCKED_UNIT_IDS,
  WEAPONS,
  aggregateRemnantEffects,
  rollBattleMutators,
  rollWeightedRemnants,
} from '../data/content';
import { SeededRng } from './rng';
import { assignEnemyTraitsForMutators, planAllEnemiesAndNextSpawns } from './resolver';

const SAVE_STORAGE_KEY = 'salt_and_signal_save_v3';
const CAREER_STORAGE_KEY = 'salt_and_signal_career_v2';
const LEGACY_CAREER_KEY = 'salt_and_signal_career_v1';

export function buildSquadUnitSave(defId: string): SquadUnitSave {
  const def = PLAYER_UNIT_DEFS[defId] ?? PLAYER_UNIT_DEFS.aegis_ram;
  return {
    defId: def.id,
    maxHp: def.maxHp,
    moveRange: def.moveRange,
    armor: def.armor,
    weapons: def.weaponIds.map((wid) => ({
      weaponId: wid,
      upgradedDmg: 0,
      upgradedPush: 0,
    })),
    xp: 0,
    level: 1,
    perk: 'NONE',
  };
}

export function createInitialSquad(
  squadId: SquadId = 'salt_salvage',
  customUnitIds?: string[]
): SquadUnitSave[] {
  if (customUnitIds && customUnitIds.length === 3) {
    const valid = customUnitIds.filter((id) => Boolean(PLAYER_UNIT_DEFS[id]));
    if (valid.length === 3) {
      return valid.map((id) => buildSquadUnitSave(id));
    }
  }
  const presetKey: Exclude<SquadId, 'custom'> =
    squadId === 'custom' ? 'salt_salvage' : squadId;
  const squadDef = SQUAD_DEFS[presetKey] ?? SQUAD_DEFS.salt_salvage;
  return squadDef.unitDefIds.map((defId) => buildSquadUnitSave(defId));
}

function buildSectorMissions(
  rng: SeededRng,
  sectorIndex: number,
  themeId: ThemeId
): MissionNode[] {
  const pickReward = () => rng.pick(REWARD_WEAPON_POOL);
  const prefix = themeId === 'salt_signal' ? 'SALT' : themeId === 'kiln_flood' ? 'KILN' : 'RAIL';
  const baseSeed = (sectorIndex + 1) * 1000;

  return [
    {
      id: `${themeId}_m1`,
      sectorIndex,
      themeId,
      nameKey: `MISSION_${prefix}_1_NAME`,
      descKey: `MISSION_${prefix}_1_DESC`,
      mapX: 16,
      mapY: 66,
      isBoss: false,
      completed: false,
      bonusClaimed: false,
      rewardCores: 2,
      rewardIntegrity: 1,
      rewardWeaponId: pickReward(),
      seedOffset: baseSeed + 101,
    },
    {
      id: `${themeId}_m2`,
      sectorIndex,
      themeId,
      nameKey: `MISSION_${prefix}_2_NAME`,
      descKey: `MISSION_${prefix}_2_DESC`,
      mapX: 33,
      mapY: 28,
      isBoss: false,
      completed: false,
      bonusClaimed: false,
      rewardCores: 2,
      rewardIntegrity: 1,
      rewardWeaponId: pickReward(),
      seedOffset: baseSeed + 202,
    },
    {
      id: `${themeId}_m3`,
      sectorIndex,
      themeId,
      nameKey: `MISSION_${prefix}_3_NAME`,
      descKey: `MISSION_${prefix}_3_DESC`,
      mapX: 50,
      mapY: 70,
      isBoss: false,
      completed: false,
      bonusClaimed: false,
      rewardCores: 2,
      rewardIntegrity: 2,
      rewardWeaponId: pickReward(),
      seedOffset: baseSeed + 303,
    },
    {
      id: `${themeId}_m4`,
      sectorIndex,
      themeId,
      nameKey: `MISSION_${prefix}_4_NAME`,
      descKey: `MISSION_${prefix}_4_DESC`,
      mapX: 62,
      mapY: 27,
      isBoss: false,
      completed: false,
      bonusClaimed: false,
      rewardCores: 3,
      rewardIntegrity: 1,
      rewardWeaponId: pickReward(),
      seedOffset: baseSeed + 404,
    },
    {
      id: `${themeId}_boss`,
      sectorIndex,
      themeId,
      nameKey: `MISSION_${prefix}_BOSS_NAME`,
      descKey: `MISSION_${prefix}_BOSS_DESC`,
      mapX: 84,
      mapY: 50,
      isBoss: true,
      completed: false,
      bonusClaimed: false,
      rewardCores: 4,
      rewardIntegrity: 2,
      rewardWeaponId: pickReward(),
      seedOffset: baseSeed + 909,
    },
  ];
}

export interface EndlessWaveScaling {
  wave: number;
  isBossWave: boolean;
  enemyHpBonus: number;
  enemyDmgBonus: number;
  initialEnemyCount: number;
  alphaChancePct: number;
  enemyArmorChancePct: number;
  enemyShieldChancePct: number;
  remnantsOnBoard: number;
  maxTurns: number;
}

/**
 * Pure deterministic Endless Mode difficulty escalation curve.
 * Enemies steadily grow tougher in HP, damage, count, alpha rate, armor, and shields every wave.
 */
export function getEndlessWaveScaling(
  wave: number,
  difficulty: Difficulty = 'NORMAL'
): EndlessWaveScaling {
  const w = Math.max(1, Math.floor(wave));
  const diffOffset = difficulty === 'NORMAL' ? 0 : 1;
  const isBossWave = w % 3 === 0;
  const enemyHpBonus = Math.floor((w - 1) * 0.85) + diffOffset + (isBossWave ? 1 : 0);
  const enemyDmgBonus = Math.floor((w - 1) / 3) + (difficulty === 'IRONMAN' && w >= 4 ? 1 : 0);
  const initialEnemyCount = Math.min(6, 3 + Math.floor((w - 1) / 3) + diffOffset);
  const alphaChancePct = Math.min(100, 15 + (w - 1) * 10 + diffOffset * 15);
  const enemyArmorChancePct = w >= 4 ? Math.min(75, (w - 3) * 10) : 0;
  const enemyShieldChancePct = w >= 7 ? Math.min(60, (w - 6) * 8) : 0;
  const remnantsOnBoard = isBossWave || w >= 4 ? 2 : 1;
  const maxTurns = isBossWave ? 5 : 4;

  return {
    wave: w,
    isBossWave,
    enemyHpBonus,
    enemyDmgBonus,
    initialEnemyCount,
    alphaChancePct,
    enemyArmorChancePct,
    enemyShieldChancePct,
    remnantsOnBoard,
    maxTurns,
  };
}

export function buildEndlessWaveMissions(rng: SeededRng, wave: number): MissionNode[] {
  const isBoss = wave % 3 === 0;
  const coreBonus = Math.min(6, Math.floor((wave - 1) / 2));
  const positions: Array<{ x: number; y: number }> = [
    { x: 24, y: 58 },
    { x: 52, y: 34 },
    { x: 78, y: 60 },
  ];

  return SECTOR_THEME_ORDER.map((themeId, idx) => {
    const prefix = themeId === 'salt_signal' ? 'SALT' : themeId === 'kiln_flood' ? 'KILN' : 'RAIL';
    const slotNum = ((wave + idx - 1) % 4) + 1;
    return {
      id: `endless_w${wave}_${themeId}`,
      sectorIndex: idx,
      themeId,
      nameKey: isBoss ? `MISSION_${prefix}_BOSS_NAME` : `MISSION_${prefix}_${slotNum}_NAME`,
      descKey: isBoss ? `MISSION_${prefix}_BOSS_DESC` : `MISSION_${prefix}_${slotNum}_DESC`,
      mapX: positions[idx].x,
      mapY: positions[idx].y,
      isBoss,
      completed: false,
      bonusClaimed: false,
      rewardCores: (isBoss ? 4 : 2) + coreBonus,
      rewardIntegrity: isBoss ? 2 : 1,
      rewardWeaponId: rng.pick(REWARD_WEAPON_POOL),
      seedOffset: wave * 131 + idx * 37 + 17,
    };
  });
}

function rollMarketRemnants(
  rng: SeededRng,
  owned: AncientRemnantId[],
  tier = 1,
  count = 6
): AncientRemnantId[] {
  return rollWeightedRemnants(rng, count, {
    owned,
    tier,
    allowOwnedFallback: true,
  });
}

export interface NewRunOptions {
  mode?: GameMode;
  squadId?: SquadId;
  customUnitIds?: string[];
  difficulty?: Difficulty;
  startThemeId?: ThemeId;
}

export function createNewRun(seed: number, options?: NewRunOptions | ThemeId): RunState {
  const opts: NewRunOptions =
    typeof options === 'string' ? { startThemeId: options } : (options ?? {});
  const mode: GameMode = opts.mode === 'ENDLESS' ? 'ENDLESS' : 'CAMPAIGN';
  const hasCustom = Boolean(opts.customUnitIds && opts.customUnitIds.length === 3);
  const squadId: SquadId = opts.squadId ?? (hasCustom ? 'custom' : 'salt_salvage');
  const difficulty: Difficulty = opts.difficulty ?? 'NORMAL';
  const startThemeId: ThemeId = opts.startThemeId ?? 'salt_signal';
  const startSectorIndex = SECTOR_THEME_ORDER.indexOf(startThemeId);
  const safeSector = startSectorIndex >= 0 ? startSectorIndex : 0;

  const rng = new SeededRng(seed);
  const missions: MissionNode[] =
    mode === 'ENDLESS'
      ? buildEndlessWaveMissions(rng, 1)
      : [
          ...buildSectorMissions(rng, 0, 'salt_signal'),
          ...buildSectorMissions(rng, 1, 'kiln_flood'),
          ...buildSectorMissions(rng, 2, 'railbreaker'),
        ];
  const marketRemnants = rollMarketRemnants(rng, [], mode === 'ENDLESS' ? 2 : 1, 6);

  const startIntegrity = difficulty === 'NORMAL' ? 7 : 6;
  const startCores = mode === 'ENDLESS' ? (difficulty === 'NORMAL' ? 4 : 3) : difficulty === 'NORMAL' ? 3 : 2;

  return {
    saveVersion: 3,
    runSeed: seed >>> 0,
    mode,
    endlessWave: 1,
    squadId,
    difficulty,
    activeThemeId: startThemeId,
    activeSectorIndex: safeSector,
    unlockedSectorIndex: 2,
    integrity: startIntegrity,
    maxIntegrity: 7,
    corePower: startCores,
    missionsCompleted: 0,
    sectorsCleared: 0,
    bonusObjectivesCompleted: 0,
    totalEnemiesKilled: 0,
    totalEnvKills: 0,
    resetsUsedTotal: 0,
    sectorRelics: [],
    ancientRemnants: [],
    marketRemnants,
    marketRerollCost: 1,
    pendingRemnantChoices: [],
    squad: createInitialSquad(squadId, opts.customUnitIds),
    inventoryWeapons: [],
    missions,
    activeBattle: null,
    pendingRewardMissionId: null,
    pendingBonusEarned: false,
    pendingRelicSelection: false,
    status: 'IN_PROGRESS',
  };
}

/**
 * Sync Pilot XP earned in battle back to the persistent squad and grant level-ups!
 * In Endless Mode, pilots continue leveling past Lv.3 indefinitely (+1 Max HP every level, +1 Weapon DMG every even level!).
 */
export function applyPostBattlePilotXp(
  squad: SquadUnitSave[],
  battle: BattleState,
  mode: GameMode = 'CAMPAIGN'
): SquadUnitSave[] {
  return squad.map((sq) => {
    const unit = Object.values(battle.units).find(
      (u) => u.team === 'PLAYER' && u.defId === sq.defId
    );
    if (!unit) return sq;
    const totalXp = unit.xp;
    let level = sq.level;
    let maxHp = sq.maxHp;
    let moveRange = sq.moveRange;
    let perk = sq.perk;
    let weapons = sq.weapons.map((w) => ({ ...w }));

    if (level < 2 && totalXp >= 3) {
      level = 2;
      maxHp += 1;
      perk = 'FORTIFIED_HULL';
    }
    if (level < 3 && totalXp >= 7) {
      level = 3;
      moveRange += 1;
      perk = 'START_SHIELD';
    }

    if (mode === 'ENDLESS') {
      // Uncapped Endless Pilot Leveling: Lv4 at 12 XP, Lv5 at 18 XP, Lv6 at 25 XP, etc.
      const xpForNextLevel = (lv: number) => 7 + Math.floor(((lv - 2) * (lv + 5)) / 2);
      while (level >= 3 && totalXp >= xpForNextLevel(level + 1)) {
        level += 1;
        maxHp += 1;
        if (level % 2 === 0 && weapons[0] && WEAPONS[weapons[0].weaponId]?.damage > 0) {
          weapons[0] = { ...weapons[0], upgradedDmg: weapons[0].upgradedDmg + 1 };
        }
      }
    }

    return { ...sq, xp: totalXp, level, maxHp, moveRange, perk, weapons };
  });
}

// =============================================================================
// CHARACTER UNLOCK, SQUAD SWAP, TRADE MARKET & ANCIENT REMNANT ECONOMY
// =============================================================================

export function unlockCharacterInCareer(
  career: CareerProfile,
  unitId: string
): { career: CareerProfile; ok: boolean } {
  const def = PLAYER_UNIT_DEFS[unitId];
  if (!def) return { career, ok: false };
  if (career.unlockedUnitIds.includes(unitId)) return { career, ok: false };
  const cost = def.unlockCost ?? 0;
  if (career.salvageShards < cost) return { career, ok: false };
  return {
    ok: true,
    career: {
      ...career,
      salvageShards: career.salvageShards - cost,
      unlockedUnitIds: [...career.unlockedUnitIds, unitId],
    },
  };
}

export function swapSquadMember(
  run: RunState,
  slotIdx: number,
  newUnitDefId: string
): RunState {
  if (slotIdx < 0 || slotIdx >= run.squad.length) return run;
  const def = PLAYER_UNIT_DEFS[newUnitDefId];
  if (!def) return run;
  // Prevent duplicates in squad
  if (run.squad.some((u, idx) => idx !== slotIdx && u.defId === newUnitDefId)) {
    return run;
  }
  const prev = run.squad[slotIdx];
  if (prev.defId === newUnitDefId) return run;

  // Preserve Pilot XP/Level progression when swapping hulls so players aren't punished!
  const nextUnit = buildSquadUnitSave(newUnitDefId);
  nextUnit.xp = prev.xp;
  nextUnit.level = prev.level;
  nextUnit.perk = prev.perk;
  if (prev.level >= 2) nextUnit.maxHp += 1;
  if (prev.level >= 3) nextUnit.moveRange += 1;

  const squad = run.squad.map((u, idx) => (idx === slotIdx ? nextUnit : u));
  return { ...run, squadId: 'custom', squad };
}

export function buyMarketWeapon(
  run: RunState,
  weaponId: string,
  costCores = 2
): { run: RunState; ok: boolean } {
  if (!WEAPONS[weaponId]) return { run, ok: false };
  if (run.corePower < costCores) return { run, ok: false };
  return {
    ok: true,
    run: {
      ...run,
      corePower: run.corePower - costCores,
      inventoryWeapons: [...run.inventoryWeapons, weaponId],
    },
  };
}

export function equipInventoryWeapon(
  run: RunState,
  invIndex: number,
  unitIdx: number,
  slotIdx: number
): RunState {
  if (invIndex < 0 || invIndex >= run.inventoryWeapons.length) return run;
  if (unitIdx < 0 || unitIdx >= run.squad.length) return run;
  if (slotIdx < 0 || slotIdx > 1) return run;

  const newWeaponId = run.inventoryWeapons[invIndex];
  if (!WEAPONS[newWeaponId]) return run;

  const nextInv = [...run.inventoryWeapons];
  nextInv.splice(invIndex, 1);

  const squad = run.squad.map((u, idx) => {
    if (idx !== unitIdx) return u;
    const weapons = u.weapons.map((w) => ({ ...w }));
    const replaced = weapons[slotIdx];
    if (replaced) {
      nextInv.push(replaced.weaponId);
      weapons[slotIdx] = { weaponId: newWeaponId, upgradedDmg: 0, upgradedPush: 0 };
    } else {
      weapons.push({ weaponId: newWeaponId, upgradedDmg: 0, upgradedPush: 0 });
    }
    return { ...u, weapons };
  });

  return { ...run, squad, inventoryWeapons: nextInv };
}

export function sellInventoryWeapon(
  run: RunState,
  career: CareerProfile,
  invIndex: number
): { run: RunState; career: CareerProfile; ok: boolean } {
  if (invIndex < 0 || invIndex >= run.inventoryWeapons.length) {
    return { run, career, ok: false };
  }
  const nextInv = [...run.inventoryWeapons];
  nextInv.splice(invIndex, 1);
  return {
    ok: true,
    run: {
      ...run,
      corePower: run.corePower + 1,
      inventoryWeapons: nextInv,
    },
    career: {
      ...career,
      salvageShards: career.salvageShards + 15,
    },
  };
}

export function buyMarketRemnant(
  run: RunState,
  career: CareerProfile,
  remnantId: AncientRemnantId
): { run: RunState; career: CareerProfile; ok: boolean } {
  const def = ANCIENT_REMNANTS[remnantId];
  if (!def) return { run, career, ok: false };
  if (run.corePower < def.buyCostCores) return { run, career, ok: false };

  // Remove only the purchased listing from marketRemnants; unlimited active remnants allowed!
  const marketIdx = run.marketRemnants.indexOf(remnantId);
  const nextMarket = [...run.marketRemnants];
  if (marketIdx >= 0) nextMarket.splice(marketIdx, 1);

  const gridBonus = def.effects.maxIntegrityBonus ?? 0;
  const discovered = career.discoveredRemnants.includes(remnantId)
    ? career.discoveredRemnants
    : [...career.discoveredRemnants, remnantId];

  return {
    ok: true,
    run: {
      ...run,
      corePower: run.corePower - def.buyCostCores,
      maxIntegrity: run.maxIntegrity + gridBonus,
      integrity: run.integrity + gridBonus,
      ancientRemnants: [...run.ancientRemnants, remnantId],
      marketRemnants: nextMarket,
    },
    career: {
      ...career,
      discoveredRemnants: discovered,
    },
  };
}

export function sellOwnedRemnant(
  run: RunState,
  career: CareerProfile,
  remnantId: AncientRemnantId
): { run: RunState; career: CareerProfile; ok: boolean } {
  const def = ANCIENT_REMNANTS[remnantId];
  const idx = run.ancientRemnants.indexOf(remnantId);
  if (!def || idx < 0) {
    return { run, career, ok: false };
  }
  const nextRemnants = [...run.ancientRemnants];
  nextRemnants.splice(idx, 1);

  const gridBonus = def.effects.maxIntegrityBonus ?? 0;
  const nextMaxIntegrity = Math.max(4, run.maxIntegrity - gridBonus);

  return {
    ok: true,
    run: {
      ...run,
      corePower: run.corePower + def.sellCores,
      maxIntegrity: nextMaxIntegrity,
      integrity: Math.min(nextMaxIntegrity, run.integrity),
      ancientRemnants: nextRemnants,
    },
    career: {
      ...career,
      salvageShards: career.salvageShards + def.sellShards,
    },
  };
}

export function restockMarketRemnants(run: RunState): { run: RunState; ok: boolean } {
  const cost = run.marketRerollCost ?? 1;
  if (run.corePower < cost) return { run, ok: false };
  const tier = run.mode === 'ENDLESS' ? run.endlessWave + 1 : run.sectorsCleared + 1;
  const rng = new SeededRng(
    (run.runSeed + run.missionsCompleted * 997 + run.ancientRemnants.length * 131 + run.corePower * 17 + cost * 53) >>> 0
  );
  const freshMarket = rollMarketRemnants(rng, run.ancientRemnants, tier, 6);
  return {
    ok: true,
    run: {
      ...run,
      corePower: run.corePower - cost,
      marketRemnants: freshMarket,
      marketRerollCost: Math.min(3, cost + 1),
    },
  };
}

export function buyGridRepair(run: RunState): { run: RunState; ok: boolean } {
  if (run.corePower < 2 || run.integrity >= run.maxIntegrity) {
    return { run, ok: false };
  }
  return {
    ok: true,
    run: {
      ...run,
      corePower: run.corePower - 2,
      integrity: Math.min(run.maxIntegrity, run.integrity + 1),
    },
  };
}

export function buyMaxGridExpansion(run: RunState): { run: RunState; ok: boolean } {
  if (run.corePower < 3) {
    return { run, ok: false };
  }
  return {
    ok: true,
    run: {
      ...run,
      corePower: run.corePower - 3,
      maxIntegrity: run.maxIntegrity + 1,
      integrity: run.integrity + 1,
    },
  };
}

export function pickPendingRemnant(
  run: RunState,
  career: CareerProfile,
  choice: AncientRemnantId | 'SKIP_FOR_CORES'
): { run: RunState; career: CareerProfile; ok: boolean } {
  const choices = run.pendingRemnantChoices ?? [];
  if (choices.length === 0) return { run, career, ok: false };

  if (choice === 'SKIP_FOR_CORES') {
    return {
      ok: true,
      run: {
        ...run,
        corePower: run.corePower + 2,
        pendingRemnantChoices: [],
      },
      career,
    };
  }

  const def = ANCIENT_REMNANTS[choice];
  if (!def || !choices.includes(choice)) return { run, career, ok: false };

  const gridBonus = def.effects.maxIntegrityBonus ?? 0;
  const discovered = career.discoveredRemnants.includes(choice)
    ? career.discoveredRemnants
    : [...career.discoveredRemnants, choice];

  return {
    ok: true,
    run: {
      ...run,
      maxIntegrity: run.maxIntegrity + gridBonus,
      integrity: run.integrity + gridBonus,
      ancientRemnants: [...run.ancientRemnants, choice],
      pendingRemnantChoices: [],
    },
    career: {
      ...career,
      discoveredRemnants: discovered,
    },
  };
}

export function rollEndlessDraftChoices(run: RunState, wasBossWave: boolean): AncientRemnantId[] {
  const rng = new SeededRng((run.runSeed + run.endlessWave * 7919 + run.ancientRemnants.length * 31) >>> 0);
  const minRarity = wasBossWave
    ? run.endlessWave >= 9
      ? 'LEGEND'
      : 'EPIC'
    : run.endlessWave >= 5
    ? 'RARE'
    : undefined;
  return rollWeightedRemnants(rng, 3, {
    owned: run.ancientRemnants,
    tier: run.endlessWave + 1,
    isBoss: wasBossWave,
    minRarity,
    allowOwnedFallback: true,
  });
}

export function buildNextEndlessWaveState(
  run: RunState,
  nextWave: number,
  mergedRemnants: AncientRemnantId[]
): { missions: MissionNode[]; marketRemnants: AncientRemnantId[] } {
  const rng = new SeededRng((run.runSeed + nextWave * 4099 + mergedRemnants.length * 19) >>> 0);
  return {
    missions: buildEndlessWaveMissions(rng, nextWave),
    marketRemnants: rollMarketRemnants(rng, mergedRemnants, nextWave + 1, 6),
  };
}

export function tradeCurrency(
  run: RunState,
  career: CareerProfile,
  direction: 'CORE_TO_SHARDS' | 'SHARDS_TO_CORE'
): { run: RunState; career: CareerProfile; ok: boolean } {
  if (direction === 'CORE_TO_SHARDS') {
    if (run.corePower < 1) return { run, career, ok: false };
    return {
      ok: true,
      run: { ...run, corePower: run.corePower - 1 },
      career: { ...career, salvageShards: career.salvageShards + 25 },
    };
  }
  if (career.salvageShards < 50) return { run, career, ok: false };
  return {
    ok: true,
    run: { ...run, corePower: run.corePower + 1 },
    career: { ...career, salvageShards: career.salvageShards - 50 },
  };
}

export function awardPostBattleShards(
  career: CareerProfile,
  battle: BattleState,
  isBoss: boolean,
  bonusEarned: boolean
): { career: CareerProfile; earnedShards: number } {
  const remAgg = aggregateRemnantEffects(battle.activeRemnants ?? []);
  const waveBonus = battle.mode === 'ENDLESS' ? (battle.endlessWave ?? 1) * 6 : 0;
  const earnedShards =
    (isBoss ? 60 : 25) +
    (bonusEarned ? 15 : 0) +
    battle.enemiesKilled * 5 +
    battle.collectedRemnants.length * 10 +
    waveBonus +
    remAgg.bonusShardsOnWin;

  const discovered = new Set<AncientRemnantId>(career.discoveredRemnants);
  for (const rid of battle.collectedRemnants) discovered.add(rid);

  return {
    earnedShards,
    career: {
      ...career,
      salvageShards: career.salvageShards + earnedShards,
      discoveredRemnants: Array.from(discovered),
    },
  };
}

export interface GenerateBattleOptions {
  enableDeployment?: boolean;
  forceArchetype?: MapArchetype;
  forceMutators?: BattleMutatorId[];
}

/**
 * Deterministic 8x8 battle generator with 4 distinct Map Archetypes, Biome hazards,
 * Battle Mutators, Enemy Counter-Traits, and optional Turn 0 Deployment phase.
 */
export function generateBattle(
  run: RunState,
  mission: MissionNode,
  overrideSeed?: number,
  options?: GenerateBattleOptions
): BattleState {
  const seed = ((overrideSeed ?? run.runSeed + mission.seedOffset * 7919) >>> 0) || 1;
  const rng = new SeededRng(seed);
  const gridSize = 8;
  const biome = BIOMES[mission.themeId];
  const activeRemnants = [...(run.ancientRemnants ?? [])];

  const tiles: TileState[] = [];
  for (let y = 0; y < gridSize; y++) {
    for (let x = 0; x < gridSize; x++) {
      tiles.push({
        x,
        y,
        terrain: 'GROUND',
        hazard: 'NONE',
        structureHp: 0,
        structureMaxHp: 0,
        structureShield: false,
        structureKind: 'NONE',
        spawnMarker: null,
        remnantId: null,
      });
    }
  }

  const at = (x: number, y: number): TileState => tiles[y * gridSize + x];
  const mapArchetype: MapArchetype =
    options?.forceArchetype ?? ALL_MAP_ARCHETYPES[rng.nextInt(ALL_MAP_ARCHETYPES.length)];
  const primaryVoid = mission.themeId === 'railbreaker' ? 'CHASM' : 'WATER';
  const secondaryVoid = mission.themeId === 'kiln_flood' ? 'WATER' : 'CHASM';

  // Sculpt one of 4 distinct tactical arena archetypes
  let structureSlots: Array<{ x: number; y: number; kind: 'SIGNAL_TOWER' | 'BREAKWATER' | 'RELAY' }>;
  let playerSpawns: Array<{ x: number; y: number }>;

  if (mapArchetype === 'TWIN_BRIDGES') {
    // Canal across y=3 with twin bridges at x=2 and x=5 — lethal knockback lanes
    for (const x of [0, 1, 3, 4, 6, 7]) {
      at(x, 3).terrain = x === 3 || x === 4 ? secondaryVoid : primaryVoid;
    }
    at(0, 2).terrain = primaryVoid;
    at(7, 2).terrain = primaryVoid;
    at(1, 2).terrain = 'MOUNTAIN';
    at(6, 2).terrain = 'MOUNTAIN';
    if (mission.themeId === 'kiln_flood') {
      at(2, 4).hazard = 'FIRE';
      at(5, 4).hazard = 'ACID';
    } else if (mission.themeId === 'railbreaker') {
      at(2, 2).hazard = 'MINE';
      at(5, 2).hazard = 'MINE';
    } else {
      at(2, 2).hazard = 'ACID';
      at(5, 4).hazard = 'MINE';
    }
    structureSlots = [
      { x: 1, y: 5, kind: 'SIGNAL_TOWER' },
      { x: 3, y: 6, kind: 'BREAKWATER' },
      { x: 4, y: 6, kind: 'RELAY' },
      { x: 6, y: 5, kind: 'SIGNAL_TOWER' },
      { x: 2, y: 6, kind: 'RELAY' },
      { x: 5, y: 6, kind: 'BREAKWATER' },
    ];
    playerSpawns = [
      { x: 2, y: 5 }, { x: 5, y: 5 }, { x: 3, y: 5 },
      { x: 4, y: 5 }, { x: 2, y: 6 }, { x: 5, y: 6 },
    ];
  } else if (mapArchetype === 'CITADEL_RING') {
    // Central beacon cluster with outer hazard pockets
    at(0, 1).terrain = primaryVoid;
    at(7, 1).terrain = primaryVoid;
    at(0, 5).terrain = secondaryVoid;
    at(7, 5).terrain = secondaryVoid;
    at(0, 3).terrain = primaryVoid;
    at(7, 3).terrain = primaryVoid;
    at(2, 2).terrain = 'MOUNTAIN';
    at(5, 2).terrain = 'MOUNTAIN';
    if (mission.themeId === 'kiln_flood') {
      at(1, 3).hazard = 'FIRE';
      at(6, 3).hazard = 'ACID';
    } else if (mission.themeId === 'railbreaker') {
      at(1, 3).hazard = 'MINE';
      at(6, 3).hazard = 'MINE';
    } else {
      at(3, 2).terrain = secondaryVoid;
      at(6, 3).hazard = 'ACID';
    }
    structureSlots = [
      { x: 3, y: 4, kind: 'SIGNAL_TOWER' },
      { x: 4, y: 4, kind: 'RELAY' },
      { x: 3, y: 5, kind: 'BREAKWATER' },
      { x: 4, y: 5, kind: 'SIGNAL_TOWER' },
      { x: 2, y: 6, kind: 'RELAY' },
      { x: 5, y: 6, kind: 'BREAKWATER' },
    ];
    playerSpawns = [
      { x: 2, y: 4 }, { x: 5, y: 4 }, { x: 3, y: 6 },
      { x: 4, y: 6 }, { x: 2, y: 5 }, { x: 5, y: 5 },
    ];
  } else if (mapArchetype === 'CROSSFIRE_YARD') {
    // Diagonal ridge & kill-pockets engineered for domino & bump chains
    at(0, 2).terrain = primaryVoid;
    at(0, 3).terrain = secondaryVoid;
    at(7, 2).terrain = secondaryVoid;
    at(7, 3).terrain = primaryVoid;
    at(2, 2).terrain = 'MOUNTAIN';
    at(4, 3).terrain = 'MOUNTAIN';
    at(5, 4).terrain = 'MOUNTAIN';
    at(3, 2).hazard = mission.themeId === 'kiln_flood' ? 'FIRE' : 'MINE';
    at(2, 3).hazard = mission.themeId === 'railbreaker' ? 'MINE' : 'ACID';
    at(5, 2).terrain = primaryVoid;
    structureSlots = [
      { x: 1, y: 5, kind: 'SIGNAL_TOWER' },
      { x: 2, y: 6, kind: 'RELAY' },
      { x: 4, y: 6, kind: 'BREAKWATER' },
      { x: 6, y: 5, kind: 'SIGNAL_TOWER' },
      { x: 3, y: 5, kind: 'RELAY' },
      { x: 5, y: 6, kind: 'BREAKWATER' },
    ];
    playerSpawns = [
      { x: 2, y: 5 }, { x: 4, y: 5 }, { x: 5, y: 6 },
      { x: 1, y: 6 }, { x: 3, y: 6 }, { x: 6, y: 6 },
    ];
  } else {
    // BREAKWATER_LINE: classic biome-distinct flanks + central choke
    if (mission.themeId === 'salt_signal') {
      const waterSlots = [
        { x: 0, y: 1 }, { x: 0, y: 2 }, { x: 7, y: 1 }, { x: 7, y: 2 },
        { x: 3, y: 2 }, { x: 4, y: 2 }, { x: 1, y: 4 }, { x: 6, y: 4 },
      ];
      for (let i = 0; i < 4; i++) {
        const pick = waterSlots[rng.nextInt(waterSlots.length)];
        at(pick.x, pick.y).terrain = i === 0 ? 'CHASM' : 'WATER';
      }
      at(0, 2).terrain = 'WATER';
      at(7, 2).terrain = 'WATER';
      at(rng.nextInt(2) === 0 ? 3 : 4, 3).terrain = 'CHASM';
    } else if (mission.themeId === 'kiln_flood') {
      const riverRow = rng.nextInt(2) === 0 ? 2 : 3;
      at(0, riverRow).terrain = 'WATER';
      at(1, riverRow).terrain = 'WATER';
      at(6, riverRow).terrain = 'WATER';
      at(7, riverRow).terrain = 'WATER';
      at(rng.nextInt(2) === 0 ? 3 : 4, 2).terrain = 'WATER';
      at(2, 3).hazard = 'FIRE';
      at(5, 3).hazard = 'ACID';
    } else {
      at(0, 2).terrain = 'CHASM';
      at(0, 3).terrain = 'CHASM';
      at(7, 2).terrain = 'CHASM';
      at(7, 3).terrain = 'CHASM';
      at(rng.nextInt(2) === 0 ? 3 : 4, 2).terrain = 'CHASM';
      at(2, 3).hazard = 'MINE';
      at(5, 3).hazard = 'MINE';
    }
    const mountainCandidates = [
      { x: 2, y: 2 }, { x: 5, y: 2 }, { x: 2, y: 4 },
      { x: 5, y: 4 }, { x: 1, y: 3 }, { x: 6, y: 3 },
    ];
    let mountainsPlaced = 0;
    for (let attempt = 0; attempt < 12 && mountainsPlaced < 2; attempt++) {
      const p = mountainCandidates[rng.nextInt(mountainCandidates.length)];
      if (at(p.x, p.y).terrain === 'GROUND' && at(p.x, p.y).hazard === 'NONE') {
        at(p.x, p.y).terrain = 'MOUNTAIN';
        mountainsPlaced++;
      }
    }
    if (mission.themeId === 'salt_signal') {
      const midHazardTile = at(rng.nextInt(2) === 0 ? 2 : 5, 3);
      if (midHazardTile.terrain === 'GROUND' && midHazardTile.structureHp === 0) {
        midHazardTile.hazard = rng.nextInt(2) === 0 ? 'ACID' : 'MINE';
      }
    }
    structureSlots = [
      { x: 1, y: 5, kind: 'SIGNAL_TOWER' },
      { x: 3, y: 6, kind: 'BREAKWATER' },
      { x: 5, y: 5, kind: 'RELAY' },
      { x: 6, y: 6, kind: 'SIGNAL_TOWER' },
      { x: 2, y: 6, kind: 'RELAY' },
      { x: 4, y: 5, kind: 'BREAKWATER' },
    ];
    playerSpawns = [
      { x: 2, y: 5 }, { x: 4, y: 6 }, { x: 5, y: 6 },
      { x: 1, y: 6 }, { x: 3, y: 5 }, { x: 4, y: 7 },
    ];
  }

  const remAgg = aggregateRemnantEffects(activeRemnants);
  const isEndless = run.mode === 'ENDLESS';
  const endlessScaling = isEndless
    ? getEndlessWaveScaling(run.endlessWave ?? 1, run.difficulty)
    : null;

  // Roll deterministic Battle Mutators (enemy counter-mechanics on Bosses, Hard/Ironman, and Endless Wave 2+)
  const mutators: BattleMutatorId[] =
    options?.forceMutators ??
    rollBattleMutators(rng, {
      mode: run.mode ?? 'CAMPAIGN',
      wave: run.endlessWave ?? 1,
      difficulty: run.difficulty,
      isBoss: mission.isBoss,
    });

  // Protected Structures (4 per battle)
  const hasSeawallRelic = run.sectorRelics.includes('SEAWALL_CAPACITOR');
  const shieldedStructureCount = (hasSeawallRelic ? 2 : 0) + remAgg.structureShieldCount;

  let structuresPlaced = 0;
  for (const s of structureSlots) {
    if (structuresPlaced >= 4) break;
    const t = at(s.x, s.y);
    if (t.terrain === 'GROUND' && t.structureHp === 0) {
      t.structureHp = s.kind === 'SIGNAL_TOWER' ? 2 : 1;
      t.structureMaxHp = t.structureHp;
      t.structureKind = s.kind;
      t.structureShield = structuresPlaced < shieldedStructureCount;
      structuresPlaced++;
    }
  }

  const units: Record<number, UnitState> = {};
  let nextEntityId = 1;

  const hasOverdriveRelic = run.sectorRelics.includes('OVERDRIVE_PISTONS');
  let pIdx = 0;
  for (const sq of run.squad) {
    const def = PLAYER_UNIT_DEFS[sq.defId] ?? PLAYER_UNIT_DEFS.aegis_ram;
    let chosen = { x: 2 + pIdx, y: 7 };
    for (const cand of playerSpawns) {
      const tile = at(cand.x, cand.y);
      const occupied = Object.values(units).some((u) => u.pos.x === cand.x && u.pos.y === cand.y);
      if (tile.terrain === 'GROUND' && tile.structureHp === 0 && tile.hazard === 'NONE' && !occupied) {
        chosen = cand;
        break;
      }
    }
    // Fallback scan across y >= 5 if archetype slots were occupied
    if (Object.values(units).some((u) => u.pos.x === chosen.x && u.pos.y === chosen.y)) {
      outer: for (let y = 5; y < gridSize; y++) {
        for (let x = 1; x < gridSize - 1; x++) {
          const tile = at(x, y);
          const occupied = Object.values(units).some((u) => u.pos.x === x && u.pos.y === y);
          if (tile.terrain === 'GROUND' && tile.structureHp === 0 && !occupied) {
            chosen = { x, y };
            break outer;
          }
        }
      }
    }
    const id = nextEntityId++;
    const bonusHp = remAgg.maxHpBonus;
    const startShield = sq.perk === 'START_SHIELD' || pIdx < remAgg.startUnitShieldCount;
    units[id] = {
      id,
      team: 'PLAYER',
      defId: def.id,
      nameKey: def.nameKey,
      pos: { ...chosen },
      hp: sq.maxHp + bonusHp,
      maxHp: sq.maxHp + bonusHp,
      armor: sq.armor || remAgg.grantArmor,
      shield: startShield,
      statuses: 0,
      moveRange: sq.moveRange + (hasOverdriveRelic ? 1 : 0) + remAgg.moveRangeBonus,
      moved: false,
      acted: false,
      flying: def.flying || remAgg.grantFlying,
      massive: def.massive,
      explodeOnDeath: false,
      explodeOnAnyDeath: false,
      priority: 0,
      weapons: sq.weapons.map((w) => ({ ...w })),
      intent: null,
      webbedByEnemyId: null,
      xp: sq.xp,
      level: sq.level,
    };
    pIdx++;
  }

  const wavePool = biome.wavePool;
  const alphaChancePct = endlessScaling
    ? endlessScaling.alphaChancePct
    : mission.sectorIndex * 20 + (run.difficulty === 'NORMAL' ? 0 : 25);

  const initialCount = endlessScaling
    ? endlessScaling.initialEnemyCount
    : mission.isBoss
    ? run.difficulty === 'NORMAL'
      ? 3
      : 4
    : run.difficulty === 'NORMAL'
    ? 3
    : 4;

  const enemyIdsToSpawn: string[] = [];
  if (mission.isBoss) {
    enemyIdsToSpawn.push(biome.bossDefId);
    for (let i = 1; i < initialCount; i++) {
      enemyIdsToSpawn.push(wavePool[rng.nextInt(wavePool.length)]);
    }
  } else {
    for (let i = 0; i < initialCount; i++) {
      enemyIdsToSpawn.push(wavePool[rng.nextInt(wavePool.length)]);
    }
  }

  const enemySpots: Array<{ x: number; y: number }> = [];
  for (let y = 0; y <= 2; y++) {
    for (let x = 1; x <= 6; x++) {
      const t = at(x, y);
      if (t.terrain === 'GROUND' && t.structureHp === 0 && t.hazard === 'NONE') {
        enemySpots.push({ x, y });
      }
    }
  }

  const volatileMutator = mutators.includes('VOLATILE_CORES');

  enemyIdsToSpawn.forEach((defId, idx) => {
    if (enemySpots.length === 0) return;
    const def = ENEMY_DEFS[defId];
    const spotIdx = rng.nextInt(enemySpots.length);
    const spot = enemySpots.splice(spotIdx, 1)[0];
    const id = nextEntityId++;
    const isBossUnit = defId === biome.bossDefId;
    const isAlpha = !isBossUnit && alphaChancePct > 0 && rng.nextInt(100) < alphaChancePct;
    const bossDifficultyHp = isBossUnit && run.difficulty !== 'NORMAL' ? 2 : 0;
    const endlessHpBonus = endlessScaling
      ? endlessScaling.enemyHpBonus + (isBossUnit ? Math.floor(endlessScaling.wave * 0.7) : 0)
      : 0;
    const maxHp = def.maxHp + (isAlpha ? 1 : 0) + bossDifficultyHp + endlessHpBonus;
    const extraArmor =
      endlessScaling && endlessScaling.enemyArmorChancePct > 0
        ? rng.nextInt(100) < endlessScaling.enemyArmorChancePct
        : false;
    const extraShield =
      endlessScaling && endlessScaling.enemyShieldChancePct > 0
        ? rng.nextInt(100) < endlessScaling.enemyShieldChancePct
        : false;
    const traits = assignEnemyTraitsForMutators(mutators, isAlpha, isBossUnit);

    units[id] = {
      id,
      team: 'ENEMY',
      defId: def.id,
      nameKey: def.nameKey,
      pos: { ...spot },
      hp: maxHp,
      maxHp,
      armor: def.armor || extraArmor,
      shield: extraShield,
      statuses: 0,
      moveRange: def.moveRange,
      moved: false,
      acted: false,
      flying: def.flying,
      massive: def.massive,
      explodeOnDeath: def.explodeOnDeath || (!isBossUnit && volatileMutator),
      explodeOnAnyDeath: def.explodeOnAnyDeath,
      priority: def.priority + idx,
      weapons: def.weaponIds.map((wid) => ({ weaponId: wid, upgradedDmg: 0, upgradedPush: 0 })),
      intent: null,
      webbedByEnemyId: null,
      xp: 0,
      level: 1,
      isAlpha: isAlpha || undefined,
      traits: traits.length > 0 ? traits : undefined,
    };
  });

  // Spawn Collectible Ancient Remnant(s) on reachable mid-board ground tiles (rarity weighted by tier/wave!)
  const desiredRemnantTiles = endlessScaling ? endlessScaling.remnantsOnBoard : 1;
  const dropTier = isEndless ? (run.endlessWave ?? 1) + 1 : mission.sectorIndex + 1;
  const rolledRemnants = rollWeightedRemnants(rng, desiredRemnantTiles, {
    owned: activeRemnants,
    tier: dropTier,
    isBoss: mission.isBoss,
    allowOwnedFallback: true,
  });

  if (rolledRemnants.length > 0) {
    const remnantCandidates: Array<{ x: number; y: number }> = [];
    for (let y = 2; y <= 4; y++) {
      for (let x = 1; x <= 6; x++) {
        const t = at(x, y);
        const occupied = Object.values(units).some((u) => u.pos.x === x && u.pos.y === y);
        if (t.terrain === 'GROUND' && t.structureHp === 0 && t.hazard === 'NONE' && !occupied) {
          remnantCandidates.push({ x, y });
        }
      }
    }
    for (const rid of rolledRemnants) {
      if (remnantCandidates.length === 0) break;
      const idx = rng.nextInt(remnantCandidates.length);
      const chosenPos = remnantCandidates.splice(idx, 1)[0];
      at(chosenPos.x, chosenPos.y).remnantId = rid;
    }
  }

  // Roll deterministic Secondary Bonus Objective
  const bonusKinds: BonusObjectiveKind[] = ['NO_GRID_DAMAGE', 'ENV_KILL', 'KILL_FOUR', 'NO_UNIT_LOST'];
  const pickedKind = bonusKinds[rng.nextInt(bonusKinds.length)];

  const bumpBonusDamage =
    (run.sectorRelics.includes('KILN_FORGING') ? 1 : 0) + remAgg.bumpBonusDmg;

  const enableDeployment = Boolean(options?.enableDeployment);

  const state: BattleState = {
    gridSize,
    themeId: mission.themeId,
    missionId: mission.id,
    difficulty: run.difficulty,
    mode: run.mode ?? 'CAMPAIGN',
    endlessWave: run.endlessWave ?? 1,
    enemyHpBonus: endlessScaling?.enemyHpBonus ?? 0,
    enemyDmgBonus: endlessScaling?.enemyDmgBonus ?? 0,
    enemyArmorChancePct: endlessScaling?.enemyArmorChancePct ?? 0,
    enemyShieldChancePct: endlessScaling?.enemyShieldChancePct ?? 0,
    mapArchetype,
    mutators,
    turnNumber: 1,
    maxTurns: endlessScaling ? endlessScaling.maxTurns : mission.isBoss ? 5 : 4,
    phase: enableDeployment ? 'DEPLOYMENT' : 'PLAYER_TURN',
    integrity: run.integrity,
    maxIntegrity: run.maxIntegrity,
    tiles,
    units,
    nextEntityId,
    enemyOrder: [],
    envTelegraphs: [],
    rngSeed: seed,
    rngState: rng.getState(),
    undoMoveStack: [],
    resetTurnUsed: run.difficulty === 'IRONMAN',
    turnStartSnapshotJson: '',
    enemiesKilled: 0,
    envKills: 0,
    playerUnitsDisabled: 0,
    damageToIntegrity: 0,
    enemyWavePool: wavePool,
    isBossMission: mission.isBoss,
    alphaChancePct,
    bumpBonusDamage,
    activeRemnants,
    collectedRemnants: [],
    censerTriggered: false,
    censerHealsUsed: 0,
    bonusObjective: {
      kind: pickedKind,
      targetCount: pickedKind === 'KILL_FOUR' ? 4 : 1,
      completed: false,
      failed: false,
      rewardCores: isEndless ? 2 : 1,
    },
  };

  if (!enableDeployment) {
    planAllEnemiesAndNextSpawns({
      state,
      events: [],
      deathQueue: [],
      deathProcessed: new Set<number>(),
      activeAttackerId: null,
    });
    state.turnStartSnapshotJson = JSON.stringify({ ...state, turnStartSnapshotJson: '' });
  }

  return state;
}

export function serializeRunState(run: RunState): string {
  return JSON.stringify(run);
}

export function deserializeRunState(json: string): RunState | null {
  try {
    const parsed = JSON.parse(json) as Partial<RunState>;
    if (!parsed || parsed.saveVersion !== 3 || !Array.isArray(parsed.squad)) {
      return null;
    }
    return {
      ...parsed,
      mode: parsed.mode === 'ENDLESS' ? 'ENDLESS' : 'CAMPAIGN',
      endlessWave: typeof parsed.endlessWave === 'number' ? parsed.endlessWave : 1,
      marketRerollCost: typeof parsed.marketRerollCost === 'number' ? parsed.marketRerollCost : 1,
      pendingRemnantChoices: Array.isArray(parsed.pendingRemnantChoices)
        ? parsed.pendingRemnantChoices
        : [],
    } as RunState;
  } catch {
    return null;
  }
}

export function saveRunToStorage(run: RunState): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(SAVE_STORAGE_KEY, serializeRunState(run));
    }
  } catch {
    // ignore
  }
}

export function loadRunFromStorage(): RunState | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(SAVE_STORAGE_KEY);
    if (!raw) return null;
    return deserializeRunState(raw);
  } catch {
    return null;
  }
}

export function clearRunStorage(): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(SAVE_STORAGE_KEY);
    }
  } catch {
    // ignore
  }
}

export function createDefaultCareer(): CareerProfile {
  return {
    version: 2,
    runsStarted: 0,
    runsWon: 0,
    sectorsClearedTotal: 0,
    totalKills: 0,
    totalEnvKills: 0,
    bestMissionsInRun: 0,
    bestEndlessWave: 0,
    bestEndlessRemnants: 0,
    unlockedAchievements: [],
    salvageShards: 90,
    unlockedUnitIds: [...STARTER_UNLOCKED_UNIT_IDS],
    discoveredRemnants: [],
  };
}

export function loadCareerProfile(): CareerProfile {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return createDefaultCareer();
    const raw = window.localStorage.getItem(CAREER_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<CareerProfile>;
      if (parsed && parsed.version === 2) {
        const def = createDefaultCareer();
        return {
          ...def,
          ...parsed,
          bestEndlessWave: typeof parsed.bestEndlessWave === 'number' ? parsed.bestEndlessWave : 0,
          bestEndlessRemnants:
            typeof parsed.bestEndlessRemnants === 'number' ? parsed.bestEndlessRemnants : 0,
          unlockedUnitIds: Array.isArray(parsed.unlockedUnitIds) && parsed.unlockedUnitIds.length >= 3
            ? parsed.unlockedUnitIds
            : def.unlockedUnitIds,
          discoveredRemnants: Array.isArray(parsed.discoveredRemnants)
            ? parsed.discoveredRemnants
            : [],
        };
      }
    }
    // Graceful upgrade from v1 career profile
    const legacyRaw = window.localStorage.getItem(LEGACY_CAREER_KEY);
    if (legacyRaw) {
      const old = JSON.parse(legacyRaw) as Record<string, unknown>;
      if (old && old.version === 1) {
        const migrated: CareerProfile = {
          ...createDefaultCareer(),
          runsStarted: typeof old.runsStarted === 'number' ? old.runsStarted : 0,
          runsWon: typeof old.runsWon === 'number' ? old.runsWon : 0,
          sectorsClearedTotal: typeof old.sectorsClearedTotal === 'number' ? old.sectorsClearedTotal : 0,
          totalKills: typeof old.totalKills === 'number' ? old.totalKills : 0,
          totalEnvKills: typeof old.totalEnvKills === 'number' ? old.totalEnvKills : 0,
          bestMissionsInRun: typeof old.bestMissionsInRun === 'number' ? old.bestMissionsInRun : 0,
          unlockedAchievements: Array.isArray(old.unlockedAchievements)
            ? (old.unlockedAchievements as string[])
            : [],
        };
        saveCareerProfile(migrated);
        return migrated;
      }
    }
    return createDefaultCareer();
  } catch {
    return createDefaultCareer();
  }
}

export function saveCareerProfile(career: CareerProfile): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(CAREER_STORAGE_KEY, JSON.stringify(career));
    }
  } catch {
    // ignore
  }
}

export function evaluateAchievements(
  career: CareerProfile,
  run: RunState,
  lastBattle?: BattleState | null
): { career: CareerProfile; newlyUnlocked: string[] } {
  const unlocked = new Set(career.unlockedAchievements);
  const newlyUnlocked: string[] = [];

  const grant = (id: string) => {
    if (!unlocked.has(id)) {
      unlocked.add(id);
      newlyUnlocked.push(id);
    }
  };

  if (run.missionsCompleted >= 1) grant('first_victory');
  if (run.totalEnvKills >= 1 || (lastBattle && lastBattle.envKills >= 1)) grant('gravity_wins');
  if (lastBattle && lastBattle.phase === 'BATTLE_WON' && lastBattle.damageToIntegrity === 0) {
    grant('perfect_sector');
  }
  if (run.bonusObjectivesCompleted >= 3) grant('bonus_hunter');
  if (run.missions.some((m) => m.id === 'salt_signal_boss' && m.completed)) grant('sector_salt');
  if (run.missions.some((m) => m.id === 'kiln_flood_boss' && m.completed)) grant('sector_kiln');
  if (run.missions.some((m) => m.id === 'railbreaker_boss' && m.completed)) grant('sector_rail');
  if (run.status === 'VICTORY') {
    grant('grand_campaign');
    if (run.difficulty === 'HARD') grant('hard_victor');
    if (run.difficulty === 'IRONMAN') grant('ironman_legend');
  }
  if (run.squad.some((s) => s.level >= 3)) grant('veteran_ace');
  if (run.mode === 'ENDLESS' && run.endlessWave >= 5) grant('endless_wave_5');
  if (run.mode === 'ENDLESS' && run.endlessWave >= 10) grant('endless_wave_10');
  if ((run.ancientRemnants?.length ?? 0) >= 10) grant('remnant_hoarder');
  if (run.ancientRemnants?.some((rid) => ANCIENT_REMNANTS[rid]?.rarity === 'COSMIC_GOD')) {
    grant('cosmic_awakening');
  }

  const totalKills = career.totalKills + (lastBattle?.enemiesKilled ?? 0);
  const totalEnvKills = career.totalEnvKills + (lastBattle?.envKills ?? 0);
  if (totalKills >= 50) grant('fifty_kills');

  const updated: CareerProfile = {
    ...career,
    totalKills,
    totalEnvKills,
    runsWon: career.runsWon + (run.status === 'VICTORY' ? 1 : 0),
    sectorsClearedTotal: Math.max(career.sectorsClearedTotal, run.sectorsCleared),
    bestMissionsInRun: Math.max(career.bestMissionsInRun, run.missionsCompleted),
    bestEndlessWave:
      run.mode === 'ENDLESS'
        ? Math.max(career.bestEndlessWave ?? 0, run.endlessWave)
        : (career.bestEndlessWave ?? 0),
    bestEndlessRemnants: Math.max(
      career.bestEndlessRemnants ?? 0,
      run.ancientRemnants?.length ?? 0
    ),
    unlockedAchievements: Array.from(unlocked),
  };

  return { career: updated, newlyUnlocked };
}
