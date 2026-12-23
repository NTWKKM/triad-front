import { DEFAULT_GAME_CONFIG } from './config.js';
import { calculateDamage } from './combat.js';
import { calculateIncome, getMineCost, getSellRefund } from './economy.js';
import { createEndlessState, stepEndlessDirector } from './endless.js';
import { SeededRng } from './rng.js';
import {
  addUltimateGauge,
  applyPowerCardChoice,
  applyUnitDamageWithShield,
  createBattlefieldEventState,
  getEffectiveAttackRange,
  getPlayerCardBonuses,
  isBattlefieldEventActive,
  rollAwakenedSpawn,
  rollPowerCardChoices,
  stepBattlefieldEvents,
  stepMidBossSpawns,
  stepPowerCards,
} from './wow.js';
import {
  TFT_FIRST_RELIC_DROP_SECONDS,
  TFT_LV3_BONUS_ARMOR,
  TFT_LV3_STAT_MULTIPLIER,
  TFT_MAX_RELICS_PER_BUILDING,
  TFT_RELIC_DROP_INTERVAL_SECONDS,
  TFT_RELIC_FORGE_COST,
  calculateInterestBonus,
  getBuildingRelicBonuses,
  getLv3UpgradeCost,
  getPlayerTraitBonuses,
  getRelicById,
  rollRelicChoices,
} from './tft.js';
import type {
  BuildingState,
  BuildingType,
  CommandResult,
  EndlessPersonality,
  GameConfig,
  GameMode,
  GameState,
  PlayerState,
  RaceId,
  Side,
  SimCommand,
  SimEvent,
  TowerState,
  UnitSide,
  UnitState,
  UnitType,
} from './types.js';

export interface CreateGameOptions {
  mode?: GameMode;
  seed?: number;
  config?: GameConfig;
  leftRace?: RaceId;
  rightRace?: RaceId;
  endlessPersonality?: EndlessPersonality;
  tftEnabled?: boolean;
}

const INITIAL_SPAWN_DELAY_SECONDS = 1.5;

export function oppositeSide(side: Side): Side {
  return side === 'left' ? 'right' : 'left';
}

export function getBaseX(side: Side, config: GameConfig): number {
  return side === 'left' ? config.arena.leftBaseX : config.arena.rightBaseX;
}

function createPlayerState(side: Side, race: RaceId, config: GameConfig): PlayerState {
  const tech1 = config.base.techLevels['1'];
  if (!tech1) {
    throw new Error('Config error: missing base.techLevels["1"]');
  }
  const raceCfg = config.races[race];
  const baseArmor =
    config.base.armor + (raceCfg.bonusArmorAppliesToStructures ? raceCfg.bonusArmor : 0);

  return {
    side,
    race,
    gold: config.economy.startingGold,
    techLevel: 1,
    techUpgrade: null,
    baseHp: tech1.maxHp,
    baseMaxHp: tech1.maxHp,
    baseArmor,
    maxSlots: tech1.buildSlots,
    buildings: [],
    kills: 0,
    lastIncome: config.economy.baseIncome,
    nonAwakenedSpawns: 0,
    ultimateGauge: 0,
    powerCards: [],
    pendingPowerCardOffer: null,
    recentDeaths: [],
    relicInventory: [],
    pendingRelicOffer: null,
    lastInterest: 0,
    nextRelicDropAt: TFT_FIRST_RELIC_DROP_SECONDS,
  };
}

export function createGameState(options: CreateGameOptions = {}): GameState {
  const config = options.config ?? DEFAULT_GAME_CONFIG;
  const mode: GameMode = options.mode ?? 'skirmish';
  const seed = (options.seed ?? 1337) >>> 0;
  const rng = new SeededRng(seed);
  const endless =
    mode === 'endless' ? createEndlessState(config, rng, options.endlessPersonality) : null;

  return {
    mode,
    seed,
    rngState: rng.getState(),
    tick: 0,
    elapsedSeconds: 0,
    incomeTimer: config.economy.incomeIntervalSeconds,
    nextEntityId: 1,
    players: {
      left: createPlayerState('left', options.leftRace ?? 'human', config),
      right: createPlayerState('right', options.rightRace ?? 'human', config),
    },
    units: [],
    towers: [],
    centerPoint: {
      controlledBy: null,
      capturingSide: null,
      captureProgress: 0,
      contested: false,
    },
    endless,
    battlefieldEvent: createBattlefieldEventState(config),
    powerCardTriggersFired: 0,
    bossSpawnsFired: 0,
    powerCardPaused: false,
    winner: null,
    tftEnabled: Boolean(options.tftEnabled),
  };
}

export function getMineCount(player: PlayerState): number {
  let count = 0;
  for (const b of player.buildings) {
    if (b.type === 'mine') count++;
  }
  return count;
}

export function getBuildingCost(
  player: PlayerState,
  buildingType: BuildingType,
  config: GameConfig
): number {
  if (buildingType === 'mine') {
    return getMineCost(getMineCount(player), config);
  }
  return config.buildings[buildingType].cost;
}

export function getSideUnitCount(state: GameState, side: Side): number {
  let count = 0;
  for (const u of state.units) {
    if (u.side === side && u.hp > 0) count++;
  }
  return count;
}

export function getSpawnerUnitType(
  player: PlayerState,
  buildingType: BuildingType,
  config: GameConfig
): UnitType | null {
  const bCfg = config.buildings[buildingType];
  if (!bCfg || bCfg.kind !== 'spawner') return null;
  if (buildingType === 'special') {
    return config.races[player.race].specialUnitType;
  }
  return bCfg.unitType ?? null;
}

function getTowerPerimeterPosition(
  state: GameState,
  side: Side,
  config: GameConfig
): { x: number; y: number } {
  const baseX = getBaseX(side, config);
  const dir = side === 'left' ? 1 : -1;
  const x = baseX + dir * config.tower.perimeterOffsetX;
  const existingYs = state.towers.filter((t) => t.side === side && t.hp > 0).map((t) => t.y);

  for (const candidateY of config.tower.perimeterYOffsets) {
    const occupied = existingYs.some((ey) => Math.abs(ey - candidateY) < 0.25);
    if (!occupied) {
      return { x, y: candidateY };
    }
  }
  return { x, y: 0 };
}

function findFreeSlotIndex(player: PlayerState): number {
  const used = new Set(player.buildings.map((b) => b.slotIndex));
  for (let i = 0; i < player.maxSlots; i++) {
    if (!used.has(i)) return i;
  }
  return -1;
}

export function applyCommand(
  state: GameState,
  command: SimCommand,
  config: GameConfig = DEFAULT_GAME_CONFIG
): CommandResult {
  if (state.winner !== null) {
    return { ok: false, reason: 'Match already finished' };
  }

  const player = state.players[command.side];

  if (command.type === 'build') {
    const bCfg = config.buildings[command.buildingType];
    if (!bCfg) {
      return { ok: false, reason: 'Unknown building type' };
    }
    if (player.techLevel < bCfg.techRequired) {
      return { ok: false, reason: `Requires Tech ${bCfg.techRequired}` };
    }
    const slotIndex = findFreeSlotIndex(player);
    if (slotIndex === -1) {
      return { ok: false, reason: 'No build slots available' };
    }
    const cost = getBuildingCost(player, command.buildingType, config);
    if (player.gold < cost) {
      return { ok: false, reason: 'Insufficient gold' };
    }

    player.gold -= cost;
    const entityId = state.nextEntityId++;
    const building: BuildingState = {
      id: entityId,
      side: command.side,
      type: command.buildingType,
      slotIndex,
      level: 1,
      investedGold: cost,
      spawnTimer: bCfg.kind === 'spawner' ? INITIAL_SPAWN_DELAY_SECONDS : 0,
    };
    player.buildings.push(building);

    if (bCfg.kind === 'tower') {
      const raceCfg = config.races[player.race];
      const cardBonuses = getPlayerCardBonuses(player, config);
      const pos = getTowerPerimeterPosition(state, command.side, config);
      const towerArmor =
        config.tower.armor +
        (raceCfg.bonusArmorAppliesToStructures ? raceCfg.bonusArmor : 0) +
        cardBonuses.structureArmorBonus;
      const tower: TowerState = {
        id: entityId,
        side: command.side,
        slotIndex,
        x: pos.x,
        y: pos.y,
        radius: config.tower.radius,
        hp: config.tower.hp,
        maxHp: config.tower.hp,
        atk: config.tower.atk,
        armor: towerArmor,
        armorType: config.tower.armorType,
        damageType: config.tower.damageType,
        range: config.tower.range,
        attackInterval: config.tower.attackInterval,
        attackCooldown: 0,
      };
      state.towers.push(tower);
    }

    return { ok: true, buildingId: building.id };
  }

  if (command.type === 'sell') {
    const idx = player.buildings.findIndex((b) => b.id === command.buildingId);
    if (idx === -1) {
      return { ok: false, reason: 'Building not found' };
    }
    const [removed] = player.buildings.splice(idx, 1);
    if (!removed) {
      return { ok: false, reason: 'Building not found' };
    }
    if (removed.relics && removed.relics.length > 0) {
      player.relicInventory = [...(player.relicInventory ?? []), ...removed.relics];
    }
    if (removed.type === 'tower') {
      state.towers = state.towers.filter((t) => t.id !== removed.id);
    }
    const refund = getSellRefund(removed.investedGold, config);
    player.gold += refund;
    return { ok: true, refund };
  }

  if (command.type === 'upgrade_tech') {
    if (player.techLevel >= 3) {
      return { ok: false, reason: 'Already at max tech level' };
    }
    if (player.techUpgrade !== null) {
      return { ok: false, reason: 'Tech upgrade already in progress' };
    }
    const nextTech = (player.techLevel + 1) as 2 | 3;
    const nextCfg = config.base.techLevels[String(nextTech)];
    if (!nextCfg) {
      return { ok: false, reason: 'Missing tech level config' };
    }
    if (player.gold < nextCfg.upgradeCost) {
      return { ok: false, reason: 'Insufficient gold' };
    }
    player.gold -= nextCfg.upgradeCost;
    player.techUpgrade = {
      targetTech: nextTech,
      remainingSeconds: nextCfg.upgradeSeconds,
      totalSeconds: nextCfg.upgradeSeconds,
    };
    return { ok: true };
  }

  if (command.type === 'upgrade_building') {
    const building = player.buildings.find((b) => b.id === command.buildingId);
    if (!building) {
      return { ok: false, reason: 'Building not found' };
    }
    const bCfg = config.buildings[building.type];
    if (!bCfg.canUpgradeLv2) {
      return { ok: false, reason: 'Building cannot be upgraded' };
    }
    if (building.level === 1) {
      if (player.techLevel < 2) {
        return { ok: false, reason: 'Requires Tech 2' };
      }
      const upgradeCost = bCfg.cost;
      if (player.gold < upgradeCost) {
        return { ok: false, reason: 'Insufficient gold' };
      }
      player.gold -= upgradeCost;
      building.level = 2;
      building.investedGold += upgradeCost;
      return {
        ok: true,
        buildingId: building.id,
        events: [{ type: 'building_upgraded', side: command.side, buildingId: building.id, level: 2 }],
      };
    }
    if (building.level === 2 && state.tftEnabled) {
      if (player.techLevel < 3) {
        return { ok: false, reason: 'Requires Tech 3' };
      }
      const upgradeCost = getLv3UpgradeCost(bCfg.cost);
      if (player.gold < upgradeCost) {
        return { ok: false, reason: 'Insufficient gold' };
      }
      player.gold -= upgradeCost;
      building.level = 3;
      building.investedGold += upgradeCost;
      return {
        ok: true,
        buildingId: building.id,
        events: [{ type: 'building_upgraded', side: command.side, buildingId: building.id, level: 3 }],
      };
    }
    return { ok: false, reason: state.tftEnabled ? 'Building already at Lv3' : 'Building already at Lv2' };
  }

  if (command.type === 'choose_power_card') {
    const events: SimEvent[] = [];
    const res = applyPowerCardChoice(state, command.side, command.cardId, config, false, events);
    return res.ok ? { ok: true, events } : { ok: false, reason: res.reason };
  }

  if (command.type === 'reroll_power_card') {
    const offer = player.pendingPowerCardOffer;
    if (!offer) {
      return { ok: false, reason: 'No active power card offer' };
    }
    const remaining = offer.rerollsRemaining ?? 0;
    if (remaining <= 0) {
      return { ok: false, reason: 'No rerolls remaining' };
    }
    const rng = new SeededRng(state.seed);
    rng.setState(state.rngState);
    offer.choices = rollPowerCardChoices(offer.offerIndex, config, rng);
    offer.rerollsRemaining = remaining - 1;
    state.rngState = rng.getState();
    return {
      ok: true,
      events: [
        {
          type: 'power_card_offered',
          side: command.side,
          choices: [...offer.choices],
          expiresIn: offer.remainingSeconds,
        },
      ],
    };
  }

  if (command.type === 'forge_relic') {
    if (!state.tftEnabled) {
      return { ok: false, reason: 'Relics require Tactics mode' };
    }
    if (player.pendingRelicOffer) {
      return { ok: false, reason: 'Choose current relic first' };
    }
    if (player.gold < TFT_RELIC_FORGE_COST) {
      return { ok: false, reason: 'Insufficient gold' };
    }
    player.gold -= TFT_RELIC_FORGE_COST;
    const rng = new SeededRng(state.seed);
    rng.setState(state.rngState);
    const choices = rollRelicChoices(rng, 3);
    state.rngState = rng.getState();
    player.pendingRelicOffer = { choices };
    return {
      ok: true,
      events: [{ type: 'relic_offered', side: command.side, choices: [...choices], freeDrop: false }],
    };
  }

  if (command.type === 'choose_relic') {
    const offer = player.pendingRelicOffer;
    if (!offer) {
      return { ok: false, reason: 'No active relic offer' };
    }
    if (!offer.choices.includes(command.relicId)) {
      return { ok: false, reason: 'Relic not in offer' };
    }
    if (!getRelicById(command.relicId)) {
      return { ok: false, reason: 'Unknown relic' };
    }
    player.relicInventory = [...(player.relicInventory ?? []), command.relicId];
    player.pendingRelicOffer = null;
    return { ok: true };
  }

  if (command.type === 'equip_relic') {
    const building = player.buildings.find((b) => b.id === command.buildingId);
    if (!building) {
      return { ok: false, reason: 'Building not found' };
    }
    const bCfg = config.buildings[building.type];
    if (bCfg.kind !== 'spawner') {
      return { ok: false, reason: 'Relics can only equip to unit spawners' };
    }
    const inv = player.relicInventory ?? [];
    const invIdx = inv.indexOf(command.relicId);
    if (invIdx === -1) {
      return { ok: false, reason: 'Relic not in inventory' };
    }
    const current = building.relics ?? [];
    if (current.length >= TFT_MAX_RELICS_PER_BUILDING) {
      return { ok: false, reason: `Max ${TFT_MAX_RELICS_PER_BUILDING} relics per slot` };
    }
    inv.splice(invIdx, 1);
    player.relicInventory = inv;
    building.relics = [...current, command.relicId];
    return {
      ok: true,
      buildingId: building.id,
      events: [
        {
          type: 'relic_equipped',
          side: command.side,
          buildingId: building.id,
          relicId: command.relicId,
        },
      ],
    };
  }

  if (command.type === 'cast_ultimate') {
    const ultCfg = config.wow.ultimates;
    if (player.techLevel < ultCfg.requiredTechLevel) {
      return { ok: false, reason: `Requires Tech ${ultCfg.requiredTechLevel}` };
    }
    if (player.ultimateGauge + 1e-9 < ultCfg.maxGauge) {
      return { ok: false, reason: 'Ultimate gauge not full' };
    }

    player.ultimateGauge = 0;
    const events: SimEvent[] = [];
    let affectedCount = 0;

    if (player.race === 'human') {
      for (const u of state.units) {
        if (u.side !== command.side || u.hp <= 0) continue;
        u.shield = Math.max(1, Math.round(u.maxHp * ultCfg.human.shieldRatio));
        u.shieldTimer = ultCfg.human.durationSeconds;
        affectedCount += 1;
      }
    } else if (player.race === 'swarm') {
      const minTime = state.elapsedSeconds - ultCfg.swarm.lookbackSeconds;
      const eligible = player.recentDeaths
        .filter((d) => d.diedAt >= minTime)
        .slice(-ultCfg.swarm.maxReviveCount);

      const unitCounts: Record<Side, number> = {
        left: getSideUnitCount(state, 'left'),
        right: getSideUnitCount(state, 'right'),
      };
      const minX = config.arena.leftBaseX + config.arena.baseRadius;
      const maxX = config.arena.rightBaseX - config.arena.baseRadius;
      const halfH = config.arena.laneHalfHeight;
      const revivedSet = new Set(eligible);

      for (const rec of eligible) {
        if (unitCounts[command.side] >= config.simulation.unitCapPerSide) break;
        const uCfg = config.units[rec.unitType];
        const x = Math.max(minX + rec.radius, Math.min(maxX - rec.radius, rec.x));
        const y = Math.max(-halfH + rec.radius, Math.min(halfH - rec.radius, rec.y));
        const hp = Math.max(1, Math.round(rec.maxHp * ultCfg.swarm.reviveHpRatio));
        const revived: UnitState = {
          id: state.nextEntityId++,
          side: command.side,
          type: rec.unitType,
          x,
          y,
          vx: 0,
          vy: 0,
          radius: rec.radius,
          hp,
          maxHp: rec.maxHp,
          shield: 0,
          shieldTimer: 0,
          atk: rec.atk,
          armor: rec.armor,
          armorType: uCfg.armorType,
          damageType: uCfg.damageType,
          range: uCfg.range,
          attackInterval: uCfg.attackInterval,
          attackCooldown: 0,
          moveSpeed: rec.moveSpeed,
          bounty: rec.bounty,
          awakened: rec.awakened,
          isBoss: false,
          targetId: null,
        };
        state.units.push(revived);
        unitCounts[command.side] += 1;
        affectedCount += 1;
        events.push({
          type: 'spawn',
          unitId: revived.id,
          side: revived.side,
          unitType: revived.type,
          x: revived.x,
          y: revived.y,
          awakened: revived.awakened,
        });
      }
      player.recentDeaths = player.recentDeaths.filter((d) => !revivedSet.has(d));
    } else if (player.race === 'mech') {
      const enemySide = oppositeSide(command.side);
      const laserDmg = ultCfg.mech.damage;
      const rng = new SeededRng(state.seed);
      rng.setState(state.rngState);
      const unitCounts: Record<Side, number> = {
        left: getSideUnitCount(state, 'left'),
        right: getSideUnitCount(state, 'right'),
      };
      const pendingSpawns: UnitState[] = [];
      const originX = getBaseX(command.side, config);

      for (const u of state.units) {
        if (u.side !== enemySide || u.hp <= 0) continue;
        affectedCount += 1;
        applyUnitDamageWithShield(u, laserDmg);
        addUltimateGauge(state, enemySide, laserDmg, config);
        events.push({
          type: 'damage',
          attackerId: 0,
          attackerSide: command.side,
          attackerType: 'ultimate',
          fromX: originX,
          fromY: 0,
          targetId: u.id,
          targetKind: 'unit',
          targetSide: enemySide,
          toX: u.x,
          toY: u.y,
          amount: laserDmg,
          isCrit: false,
        });
        if (u.hp <= 0) {
          handleUnitDeath(state, u, command.side, config, rng, events, unitCounts, pendingSpawns);
        }
      }

      if (state.units.some((u) => u.hp <= 0)) {
        state.units = state.units.filter((u) => u.hp > 0);
      }
      for (const s of pendingSpawns) {
        state.units.push(s);
      }
      state.rngState = rng.getState();
    }

    events.push({
      type: 'ultimate_cast',
      side: command.side,
      race: player.race,
      affectedCount,
    });
    return { ok: true, events };
  }

  return { ok: false, reason: 'Unknown command' };
}

function spawnUnit(
  state: GameState,
  side: Side,
  unitType: UnitType,
  buildingLevel: 1 | 2 | 3,
  lv2StatMultiplier: number,
  config: GameConfig,
  rng: SeededRng,
  overridePos?: { x: number; y: number },
  applyRaceHpMultiplier = true,
  statScale?: { hpMultiplier: number; atkMultiplier: number },
  awakened = false,
  sourceBuilding?: BuildingState
): UnitState {
  const uCfg = config.units[unitType];
  const player = state.players[side];
  const raceCfg = config.races[player.race];
  const cardBonuses = getPlayerCardBonuses(player, config);
  const traitBonuses = state.tftEnabled ? getPlayerTraitBonuses(player) : null;
  const relicBonuses =
    state.tftEnabled && sourceBuilding ? getBuildingRelicBonuses(sourceBuilding) : null;

  const lvMult =
    buildingLevel === 3
      ? TFT_LV3_STAT_MULTIPLIER
      : buildingLevel === 2
        ? lv2StatMultiplier
        : 1.0;
  const lv3Armor = buildingLevel === 3 ? TFT_LV3_BONUS_ARMOR : 0;
  const raceHpMult = applyRaceHpMultiplier ? raceCfg.unitHpMultiplier : 1.0;
  const awkCfg = config.wow.awakened;
  const awkHpMult = awakened ? awkCfg.hpMultiplier : 1.0;
  const awkAtkMult = awakened ? awkCfg.atkMultiplier : 1.0;
  const awkRadiusMult = awakened ? awkCfg.radiusMultiplier : 1.0;
  const awkBountyMult = awakened ? awkCfg.bountyMultiplier : 1.0;

  const totalHpBonus =
    cardBonuses.hpBonus + (traitBonuses?.hpBonus ?? 0) + (relicBonuses?.hpBonus ?? 0);
  const totalAtkBonus =
    cardBonuses.atkBonus + (traitBonuses?.atkBonus ?? 0) + (relicBonuses?.atkBonus ?? 0);
  const totalMoveBonus =
    cardBonuses.moveSpeedBonus +
    (traitBonuses?.moveSpeedBonus ?? 0) +
    (relicBonuses?.moveSpeedBonus ?? 0);
  const totalArmorBonus =
    cardBonuses.unitArmorBonus +
    (traitBonuses?.armorBonus ?? 0) +
    (relicBonuses?.armorBonus ?? 0) +
    lv3Armor;

  const maxHp = Math.max(
    1,
    Math.round(
      uCfg.hp *
        raceHpMult *
        lvMult *
        (1 + totalHpBonus) *
        (statScale?.hpMultiplier ?? 1) *
        awkHpMult
    )
  );
  const atk = Math.max(
    1,
    Math.round(
      uCfg.atk *
        lvMult *
        (1 + totalAtkBonus) *
        (statScale?.atkMultiplier ?? 1) *
        awkAtkMult
    )
  );
  const armor = uCfg.armor + raceCfg.bonusArmor + totalArmorBonus;
  const moveSpeed = uCfg.moveSpeed * (1 + totalMoveBonus);
  const starRadiusMult = buildingLevel === 3 ? 1.16 : 1.0;
  const radius = uCfg.radius * awkRadiusMult * starRadiusMult;
  const bounty = Math.round(uCfg.bounty * awkBountyMult);

  const baseX = getBaseX(side, config);
  const dir = side === 'left' ? 1 : -1;
  const minX = config.arena.leftBaseX + config.arena.baseRadius + radius;
  const maxX = config.arena.rightBaseX - config.arena.baseRadius - radius;
  const maxY = config.arena.laneHalfHeight - radius;

  const rawX = overridePos ? overridePos.x : baseX + dir * config.arena.spawnOffsetX;
  const rawY = overridePos
    ? overridePos.y
    : rng.nextRange(-config.arena.spawnJitterY, config.arena.spawnJitterY);

  const x = Math.max(minX, Math.min(maxX, rawX));
  const y = Math.max(-maxY, Math.min(maxY, rawY));

  const unit: UnitState = {
    id: state.nextEntityId++,
    side,
    type: unitType,
    x,
    y,
    vx: 0,
    vy: 0,
    radius,
    hp: maxHp,
    maxHp,
    shield: 0,
    shieldTimer: 0,
    atk,
    armor,
    armorType: uCfg.armorType,
    damageType: uCfg.damageType,
    range: uCfg.range,
    attackInterval: uCfg.attackInterval,
    attackCooldown: 0,
    moveSpeed,
    bounty,
    awakened,
    isBoss: false,
    targetId: null,
    starLevel: buildingLevel,
    relics: sourceBuilding?.relics?.length ? [...sourceBuilding.relics] : undefined,
    critChanceBonus: (traitBonuses?.critChanceBonus ?? 0) + (relicBonuses?.critChanceBonus ?? 0),
    lifesteal: relicBonuses?.lifesteal ?? 0,
    bountyBonus: relicBonuses?.bountyBonus ?? 0,
  };
  return unit;
}

function edgeDistance(ax: number, ay: number, ar: number, bx: number, by: number, br: number): number {
  return Math.hypot(bx - ax, by - ay) - ar - br;
}

function handleUnitDeath(
  state: GameState,
  deadUnit: UnitState,
  killerSide: UnitSide,
  config: GameConfig,
  rng: SeededRng,
  events: SimEvent[],
  unitCounts: Record<Side, number>,
  pendingSpawns: UnitState[]
): void {
  // Neutral Mid Boss recruitment on last-hit by a player side
  if (deadUnit.isBoss && deadUnit.side === 'neutral') {
    if (killerSide === 'left' || killerSide === 'right') {
      deadUnit.side = killerSide;
      deadUnit.hp = deadUnit.maxHp;
      deadUnit.shield = 0;
      deadUnit.shieldTimer = 0;
      deadUnit.targetId = null;
      unitCounts[killerSide] += 1;
      events.push({
        type: 'boss_recruited',
        unitId: deadUnit.id,
        side: killerSide,
        x: deadUnit.x,
        y: deadUnit.y,
      });
      if (state.tftEnabled) {
        const kp = state.players[killerSide];
        if (!kp.pendingRelicOffer) {
          const choices = rollRelicChoices(rng, 3);
          kp.pendingRelicOffer = { choices };
          events.push({ type: 'relic_offered', side: killerSide, choices: [...choices], freeDrop: true });
        }
      }
    } else {
      deadUnit.hp = 1;
    }
    return;
  }

  let awardedBounty = 0;
  if (killerSide === 'left' || killerSide === 'right') {
    const killerBonuses = getPlayerCardBonuses(state.players[killerSide], config);
    const goldRushMult = isBattlefieldEventActive(state, 'gold_rush')
      ? config.wow.events.goldRush.bountyMultiplier
      : 1;
    awardedBounty = Math.round(
      deadUnit.bounty * (1 + killerBonuses.bountyBonus) * goldRushMult
    );
    state.players[killerSide].gold += awardedBounty;
    state.players[killerSide].kills += 1;
  }

  if (deadUnit.side === 'left' || deadUnit.side === 'right') {
    unitCounts[deadUnit.side] = Math.max(0, unitCounts[deadUnit.side] - 1);
    if (!deadUnit.isBoss) {
      state.players[deadUnit.side].recentDeaths.push({
        unitType: deadUnit.type,
        maxHp: deadUnit.maxHp,
        atk: deadUnit.atk,
        armor: deadUnit.armor,
        moveSpeed: deadUnit.moveSpeed,
        radius: deadUnit.radius,
        bounty: deadUnit.bounty,
        awakened: deadUnit.awakened,
        x: deadUnit.x,
        y: deadUnit.y,
        diedAt: state.elapsedSeconds,
      });
    }
  }

  events.push({
    type: 'death',
    unitId: deadUnit.id,
    side: deadUnit.side,
    x: deadUnit.x,
    y: deadUnit.y,
    bounty: awardedBounty,
    killerSide,
  });

  const deadCfg = config.units[deadUnit.type];
  if (
    (deadUnit.side === 'left' || deadUnit.side === 'right') &&
    deadCfg.deathSpawnUnitType &&
    deadCfg.deathSpawnCount &&
    deadCfg.deathSpawnCount > 0
  ) {
    const count = deadCfg.deathSpawnCount;
    for (let i = 0; i < count; i++) {
      if (unitCounts[deadUnit.side] >= config.simulation.unitCapPerSide) break;
      const angle = (Math.PI * 2 * i) / count;
      const offsetR = 0.65;
      const spawned = spawnUnit(
        state,
        deadUnit.side,
        deadCfg.deathSpawnUnitType,
        1,
        1.0,
        config,
        rng,
        {
          x: deadUnit.x + Math.cos(angle) * offsetR,
          y: deadUnit.y + Math.sin(angle) * offsetR,
        },
        false
      );
      pendingSpawns.push(spawned);
      unitCounts[deadUnit.side] += 1;
      events.push({
        type: 'spawn',
        unitId: spawned.id,
        side: spawned.side,
        unitType: spawned.type,
        x: spawned.x,
        y: spawned.y,
      });
    }
  }
}

function handleTowerDestroyed(
  state: GameState,
  tower: TowerState,
  killerSide: Side,
  events: SimEvent[]
): void {
  const owner = state.players[tower.side];
  owner.buildings = owner.buildings.filter((b) => b.id !== tower.id);
  events.push({
    type: 'tower_destroyed',
    towerId: tower.id,
    side: tower.side,
    x: tower.x,
    y: tower.y,
    killerSide,
  });
}

export function stepSimulation(
  state: GameState,
  config: GameConfig = DEFAULT_GAME_CONFIG
): SimEvent[] {
  if (state.winner !== null || state.powerCardPaused) {
    return [];
  }

  const events: SimEvent[] = [];
  const dt = 1 / config.simulation.tickRate;
  const rng = new SeededRng(state.seed);
  rng.setState(state.rngState);

  state.tick += 1;
  state.elapsedSeconds = state.tick * dt;

  // 0a. Decay temporary shields & prune expired recentDeaths records
  for (const u of state.units) {
    if (u.shieldTimer > 0) {
      u.shieldTimer -= dt;
      if (u.shieldTimer <= 1e-9) {
        u.shield = 0;
        u.shieldTimer = 0;
      }
    }
  }
  const deathCutoff = state.elapsedSeconds - config.wow.ultimates.swarm.lookbackSeconds;
  for (const side of ['left', 'right'] as const) {
    const rd = state.players[side].recentDeaths;
    if (rd.length > 0 && rd[0]!.diedAt < deathCutoff) {
      state.players[side].recentDeaths = rd.filter((d) => d.diedAt >= deathCutoff);
    }
  }

  // 0b. Power Card triggers & Skirmish auto-pick countdown
  stepPowerCards(state, dt, config, rng, events);
  if (state.powerCardPaused) {
    state.rngState = rng.getState();
    return events;
  }

  // 0c. Mid Boss scheduled spawns (7m & 14m)
  stepMidBossSpawns(state, config, events);

  // 0. Tech upgrade timers
  for (const side of ['left', 'right'] as const) {
    const player = state.players[side];
    if (player.techUpgrade) {
      player.techUpgrade.remainingSeconds -= dt;
      if (player.techUpgrade.remainingSeconds <= 1e-9) {
        const targetTech = player.techUpgrade.targetTech;
        const nextCfg = config.base.techLevels[String(targetTech)];
        if (nextCfg) {
          const deltaHp = nextCfg.maxHp - player.baseMaxHp;
          player.techLevel = targetTech;
          player.baseMaxHp = nextCfg.maxHp;
          player.baseHp = Math.min(player.baseMaxHp, player.baseHp + deltaHp);
          player.maxSlots = nextCfg.buildSlots;
          events.push({ type: 'tech_upgraded', side, techLevel: targetTech });
        }
        player.techUpgrade = null;
      }
    }
  }

  // 1. Building spawns (respecting per-side unit cap)
  const unitCounts: Record<Side, number> = {
    left: getSideUnitCount(state, 'left'),
    right: getSideUnitCount(state, 'right'),
  };

  const pendingSpawns: UnitState[] = [];

  // 0d. Battlefield Events (warning, active, Meteor Shower)
  stepBattlefieldEvents(state, dt, config, rng, events, (deadUnit) => {
    handleUnitDeath(state, deadUnit, 'neutral', config, rng, events, unitCounts, pendingSpawns);
  });

  // 0c2. TFT free Relic Anvil drops
  if (state.tftEnabled) {
    const dropSides: readonly Side[] = state.mode === 'endless' ? ['left'] : ['left'];
    for (const side of dropSides) {
      const player = state.players[side];
      const nextAt = player.nextRelicDropAt ?? TFT_FIRST_RELIC_DROP_SECONDS;
      if (state.elapsedSeconds + 1e-9 >= nextAt && !player.pendingRelicOffer) {
        const choices = rollRelicChoices(rng, 3);
        player.pendingRelicOffer = { choices };
        player.nextRelicDropAt = nextAt + TFT_RELIC_DROP_INTERVAL_SECONDS;
        events.push({ type: 'relic_offered', side, choices: [...choices], freeDrop: true });
      }
    }
  }

  for (const side of ['left', 'right'] as const) {
    const player = state.players[side];
    const raceCfg = config.races[player.race];
    const cardBonuses = getPlayerCardBonuses(player, config);
    const traitBonuses = state.tftEnabled ? getPlayerTraitBonuses(player) : null;
    const baseSpawnSpeedMult =
      raceCfg.spawnSpeedMultiplier *
      (1 + cardBonuses.spawnSpeedBonus + (traitBonuses?.spawnSpeedBonus ?? 0));
    for (const b of player.buildings) {
      const bCfg = config.buildings[b.type];
      if (bCfg.kind !== 'spawner') continue;
      const unitType = getSpawnerUnitType(player, b.type, config);
      if (!unitType) continue;
      if (unitCounts[side] >= config.simulation.unitCapPerSide) continue;

      const relicSpawnBonus = state.tftEnabled ? getBuildingRelicBonuses(b).spawnSpeedBonus : 0;
      const spawnSpeedMult = baseSpawnSpeedMult * (1 + relicSpawnBonus);

      b.spawnTimer -= dt;
      if (b.spawnTimer <= 0) {
        const isAwakened = rollAwakenedSpawn(player, config, rng);
        const unit = spawnUnit(
          state,
          side,
          unitType,
          b.level,
          bCfg.lv2StatMultiplier,
          config,
          rng,
          undefined,
          true,
          undefined,
          isAwakened,
          b
        );
        state.units.push(unit);
        unitCounts[side] += 1;
        const baseInterval = config.units[unitType].spawnInterval;
        b.spawnTimer = baseInterval / spawnSpeedMult;
        events.push({
          type: 'spawn',
          unitId: unit.id,
          side,
          unitType: unit.type,
          x: unit.x,
          y: unit.y,
          awakened: isAwakened,
        });
        if (isAwakened) {
          events.push({
            type: 'unit_awakened',
            unitId: unit.id,
            side,
            unitType: unit.type,
            x: unit.x,
            y: unit.y,
          });
        }
      }
    }
  }

  // 1a. Endless Mode Wave Director (controls right-side wave spawning)
  if (state.mode === 'endless' && state.endless) {
    stepEndlessDirector(
      state,
      dt,
      config,
      rng,
      (unitType, hpMultiplier, atkMultiplier) => {
        if (unitCounts.right >= config.simulation.unitCapPerSide) return null;
        const unit = spawnUnit(state, 'right', unitType, 1, 1.0, config, rng, undefined, true, {
          hpMultiplier,
          atkMultiplier,
        });
        state.units.push(unit);
        unitCounts.right += 1;
        events.push({
          type: 'spawn',
          unitId: unit.id,
          side: 'right',
          unitType: unit.type,
          x: unit.x,
          y: unit.y,
        });
        return unit;
      },
      events
    );
  }

  // 1b. Paladin AoE Heal Aura (20 HP/s, r=2.5, no self-heal, stacks across Paladins)
  const emitHealPulse = state.tick % config.simulation.tickRate === 0;
  for (const healer of state.units) {
    if (healer.hp <= 0 || healer.side === 'neutral') continue;
    const hCfg = config.units[healer.type];
    if (!hCfg.auraHealPerSecond || !hCfg.auraHealRadius) continue;

    const healAmount = hCfg.auraHealPerSecond * dt;
    const rSq = hCfg.auraHealRadius * hCfg.auraHealRadius;
    let totalHealed = 0;

    for (const ally of state.units) {
      if (ally.id === healer.id || ally.side !== healer.side || ally.hp <= 0) continue;
      if (ally.hp >= ally.maxHp) continue;
      const dx = ally.x - healer.x;
      const dy = ally.y - healer.y;
      if (dx * dx + dy * dy <= rSq) {
        const before = ally.hp;
        ally.hp = Math.min(ally.maxHp, ally.hp + healAmount);
        totalHealed += ally.hp - before;
      }
    }

    if (emitHealPulse && totalHealed > 0) {
      events.push({
        type: 'heal',
        sourceId: healer.id,
        side: healer.side,
        x: healer.x,
        y: healer.y,
        radius: hCfg.auraHealRadius,
        totalHealed,
      });
    }
  }

  // 2. Unit targeting, combat, splash, and movement intent
  const moveIntents = new Map<number, { vx: number; vy: number }>();
  const manaStormActive = isBattlefieldEventActive(state, 'mana_storm');
  const eventDamageBuffs = manaStormActive ? [config.wow.events.manaStorm.damageBonus] : undefined;

  for (const unit of state.units) {
    if (unit.hp <= 0) continue;

    if (unit.attackCooldown > 0) {
      unit.attackCooldown = Math.max(0, unit.attackCooldown - dt);
    }

    const uCfg = config.units[unit.type];
    const effRange = getEffectiveAttackRange(unit.range, state, config);
    const isNeutral = unit.side === 'neutral';
    const enemySide: Side | null = isNeutral ? null : oppositeSide(unit.side as Side);
    const enemyBaseX = enemySide ? getBaseX(enemySide, config) : config.arena.centerX;
    const enemyBaseDist = enemySide
      ? edgeDistance(unit.x, unit.y, unit.radius, enemyBaseX, 0, config.arena.baseRadius)
      : Infinity;
    const attackerCritBonus = isNeutral
      ? 0
      : getPlayerCardBonuses(state.players[unit.side as Side], config).critChanceBonus +
        (unit.critChanceBonus ?? 0);
    const attackerStructBonus =
      isNeutral || !state.tftEnabled
        ? 0
        : getPlayerTraitBonuses(state.players[unit.side as Side]).structureDamageBonus;

    // Find nearest living enemy unit (player units also target neutral Mid Boss; neutral boss targets both sides)
    let nearestEnemy: UnitState | null = null;
    let nearestEnemyDist = Infinity;

    for (const other of state.units) {
      if (other.hp <= 0 || other.side === unit.side) continue;
      const d = edgeDistance(unit.x, unit.y, unit.radius, other.x, other.y, other.radius);
      if (d < nearestEnemyDist) {
        nearestEnemyDist = d;
        nearestEnemy = other;
      }
    }

    // Find nearest living enemy defense tower (neutral boss ignores towers)
    let nearestTower: TowerState | null = null;
    let nearestTowerDist = Infinity;

    if (!isNeutral) {
      for (const tower of state.towers) {
        if (tower.side === unit.side || tower.hp <= 0) continue;
        const d = edgeDistance(unit.x, unit.y, unit.radius, tower.x, tower.y, tower.radius);
        if (d < nearestTowerDist) {
          nearestTowerDist = d;
          nearestTower = tower;
        }
      }
    }

    const unitInRange = nearestEnemy !== null && nearestEnemyDist <= effRange;
    const towerInRange = nearestTower !== null && nearestTowerDist <= effRange;
    const baseInRange = !isNeutral && enemyBaseDist <= effRange;

    let targetUnit: UnitState | null = null;
    let targetTower: TowerState | null = null;
    let targetBase = false;

    if (uCfg.prioritizeStructures) {
      // Siege prioritizes Towers & Base before enemy units
      if (towerInRange && baseInRange) {
        if (nearestTowerDist <= enemyBaseDist) {
          targetTower = nearestTower;
        } else {
          targetBase = true;
        }
      } else if (towerInRange) {
        targetTower = nearestTower;
      } else if (baseInRange) {
        targetBase = true;
      } else if (unitInRange) {
        targetUnit = nearestEnemy;
      }
    } else {
      // Non-siege picks closest valid target in range
      let bestDist = Infinity;
      if (unitInRange && nearestEnemyDist < bestDist) {
        bestDist = nearestEnemyDist;
        targetUnit = nearestEnemy;
      }
      if (towerInRange && nearestTowerDist < bestDist) {
        bestDist = nearestTowerDist;
        targetUnit = null;
        targetTower = nearestTower;
      }
      if (baseInRange && enemyBaseDist < bestDist) {
        targetUnit = null;
        targetTower = null;
        targetBase = true;
      }
    }

    if (targetUnit || targetTower || targetBase) {
      unit.targetId = targetUnit ? targetUnit.id : targetTower ? targetTower.id : 'base';
      moveIntents.set(unit.id, { vx: 0, vy: 0 });

      if (unit.attackCooldown <= 0) {
        unit.attackCooldown = unit.attackInterval;

        let impactX = enemyBaseX;
        let impactY = 0;
        let primaryUnitId: number | null = null;
        let primaryTowerId: number | null = null;

        if (targetUnit) {
          impactX = targetUnit.x;
          impactY = targetUnit.y;
          primaryUnitId = targetUnit.id;
          const res = calculateDamage(
            {
              atk: unit.atk,
              damageType: unit.damageType,
              armor: targetUnit.armor,
              armorType: targetUnit.armorType,
              damageBuffs: eventDamageBuffs,
              critChanceBonus: attackerCritBonus,
            },
            config,
            rng
          );
          applyUnitDamageWithShield(targetUnit, res.damage);
          if (unit.lifesteal && unit.lifesteal > 0 && unit.hp < unit.maxHp) {
            unit.hp = Math.min(unit.maxHp, unit.hp + Math.round(res.damage * unit.lifesteal));
          }
          if (targetUnit.side !== 'neutral') {
            addUltimateGauge(state, targetUnit.side, res.damage, config);
          }
          events.push({
            type: 'damage',
            attackerId: unit.id,
            attackerSide: unit.side,
            attackerType: unit.type,
            fromX: unit.x,
            fromY: unit.y,
            targetId: targetUnit.id,
            targetKind: 'unit',
            targetSide: targetUnit.side,
            toX: targetUnit.x,
            toY: targetUnit.y,
            amount: res.damage,
            isCrit: res.isCrit,
          });

          if (targetUnit.hp <= 0) {
            handleUnitDeath(state, targetUnit, unit.side, config, rng, events, unitCounts, pendingSpawns);
            if (unit.bountyBonus && unit.bountyBonus > 0 && (unit.side === 'left' || unit.side === 'right')) {
              state.players[unit.side].gold += Math.round(targetUnit.bounty * unit.bountyBonus);
            }
          }
        } else if (targetTower && enemySide) {
          impactX = targetTower.x;
          impactY = targetTower.y;
          primaryTowerId = targetTower.id;
          const structBuffs =
            attackerStructBonus > 0
              ? [...(eventDamageBuffs ?? []), attackerStructBonus]
              : eventDamageBuffs;
          const res = calculateDamage(
            {
              atk: unit.atk,
              damageType: unit.damageType,
              armor: targetTower.armor,
              armorType: targetTower.armorType,
              damageBuffs: structBuffs,
              critChanceBonus: attackerCritBonus,
            },
            config,
            rng
          );
          targetTower.hp = Math.max(0, targetTower.hp - res.damage);
          addUltimateGauge(state, enemySide, res.damage, config);
          events.push({
            type: 'damage',
            attackerId: unit.id,
            attackerSide: unit.side,
            attackerType: unit.type,
            fromX: unit.x,
            fromY: unit.y,
            targetId: targetTower.id,
            targetKind: 'tower',
            targetSide: enemySide,
            toX: targetTower.x,
            toY: targetTower.y,
            amount: res.damage,
            isCrit: res.isCrit,
          });

          if (targetTower.hp <= 0) {
            handleTowerDestroyed(state, targetTower, unit.side as Side, events);
          }
        } else if (targetBase && enemySide) {
          const enemyPlayer = state.players[enemySide];
          const baseStructBuffs =
            attackerStructBonus > 0
              ? [...(eventDamageBuffs ?? []), attackerStructBonus]
              : eventDamageBuffs;
          const res = calculateDamage(
            {
              atk: unit.atk,
              damageType: unit.damageType,
              armor: enemyPlayer.baseArmor,
              armorType: config.base.armorType,
              damageBuffs: baseStructBuffs,
              critChanceBonus: attackerCritBonus,
            },
            config,
            rng
          );
          const isEndlessPortal = state.mode === 'endless' && enemySide === 'right';
          const appliedDamage = isEndlessPortal ? 0 : res.damage;
          if (!isEndlessPortal) {
            enemyPlayer.baseHp = Math.max(0, enemyPlayer.baseHp - appliedDamage);
            addUltimateGauge(state, enemySide, appliedDamage, config);
          }
          events.push({
            type: 'damage',
            attackerId: unit.id,
            attackerSide: unit.side,
            attackerType: unit.type,
            fromX: unit.x,
            fromY: unit.y,
            targetId: 'base',
            targetKind: 'base',
            targetSide: enemySide,
            toX: enemyBaseX,
            toY: 0,
            amount: appliedDamage,
            isCrit: res.isCrit,
          });

          if (!isEndlessPortal && enemyPlayer.baseHp <= 0 && state.winner === null) {
            state.winner = unit.side as Side;
            events.push({ type: 'victory', winner: unit.side as Side });
          }
        }

        // Titan / Boss explosive AoE splash (full damage to all enemies in radius)
        if (uCfg.splashRadius && uCfg.splashRadius > 0) {
          const splashSq = uCfg.splashRadius * uCfg.splashRadius;
          events.push({
            type: 'splash',
            side: unit.side,
            x: impactX,
            y: impactY,
            radius: uCfg.splashRadius,
          });

          for (const other of state.units) {
            if (other.side === unit.side || other.hp <= 0 || other.id === primaryUnitId) continue;
            const dx = other.x - impactX;
            const dy = other.y - impactY;
            if (dx * dx + dy * dy <= splashSq) {
              const sRes = calculateDamage(
                {
                  atk: unit.atk,
                  damageType: unit.damageType,
                  armor: other.armor,
                  armorType: other.armorType,
                  damageBuffs: eventDamageBuffs,
                  critChanceBonus: attackerCritBonus,
                },
                config,
                rng
              );
              applyUnitDamageWithShield(other, sRes.damage);
              if (other.side !== 'neutral') {
                addUltimateGauge(state, other.side, sRes.damage, config);
              }
              events.push({
                type: 'damage',
                attackerId: unit.id,
                attackerSide: unit.side,
                attackerType: unit.type,
                fromX: impactX,
                fromY: impactY,
                targetId: other.id,
                targetKind: 'unit',
                targetSide: other.side,
                toX: other.x,
                toY: other.y,
                amount: sRes.damage,
                isCrit: sRes.isCrit,
              });
              if (other.hp <= 0) {
                handleUnitDeath(state, other, unit.side, config, rng, events, unitCounts, pendingSpawns);
              }
            }
          }

          if (enemySide) {
            for (const tower of state.towers) {
              if (tower.side !== enemySide || tower.hp <= 0 || tower.id === primaryTowerId) continue;
              const dx = tower.x - impactX;
              const dy = tower.y - impactY;
              if (dx * dx + dy * dy <= splashSq) {
                const sRes = calculateDamage(
                  {
                    atk: unit.atk,
                    damageType: unit.damageType,
                    armor: tower.armor,
                    armorType: tower.armorType,
                    damageBuffs: eventDamageBuffs,
                    critChanceBonus: attackerCritBonus,
                  },
                  config,
                  rng
                );
                tower.hp = Math.max(0, tower.hp - sRes.damage);
                addUltimateGauge(state, enemySide, sRes.damage, config);
                events.push({
                  type: 'damage',
                  attackerId: unit.id,
                  attackerSide: unit.side,
                  attackerType: unit.type,
                  fromX: impactX,
                  fromY: impactY,
                  targetId: tower.id,
                  targetKind: 'tower',
                  targetSide: enemySide,
                  toX: tower.x,
                  toY: tower.y,
                  amount: sRes.damage,
                  isCrit: sRes.isCrit,
                });
                if (tower.hp <= 0) {
                  handleTowerDestroyed(state, tower, unit.side as Side, events);
                }
              }
            }
          }
        }
      }
    } else {
      // Move toward nearest aware target or march down the lane toward enemy structures
      unit.targetId = null;
      let goalX = enemyBaseX;
      let goalY = unit.y * 0.85;

      if (isNeutral) {
        // Neutral Mid Boss guards center within leashRadius
        const leash = config.wow.midBoss.leashRadius;
        if (
          nearestEnemy &&
          Math.hypot(nearestEnemy.x - config.arena.centerX, nearestEnemy.y) <= leash
        ) {
          goalX = nearestEnemy.x;
          goalY = nearestEnemy.y;
        } else {
          goalX = config.arena.centerX;
          goalY = 0;
        }
      } else if (uCfg.prioritizeStructures) {
        if (nearestTower && nearestTowerDist <= enemyBaseDist) {
          goalX = nearestTower.x;
          goalY = nearestTower.y;
        }
      } else {
        const awareEnemy =
          nearestEnemy && nearestEnemyDist <= config.arena.laneAwarenessRange ? nearestEnemy : null;
        const awareTower =
          nearestTower && nearestTowerDist <= config.arena.laneAwarenessRange ? nearestTower : null;
        if (awareEnemy && awareTower) {
          if (nearestEnemyDist <= nearestTowerDist) {
            goalX = awareEnemy.x;
            goalY = awareEnemy.y;
          } else {
            goalX = awareTower.x;
            goalY = awareTower.y;
          }
        } else if (awareEnemy) {
          goalX = awareEnemy.x;
          goalY = awareEnemy.y;
        } else if (awareTower) {
          goalX = awareTower.x;
          goalY = awareTower.y;
        }
      }

      const dx = goalX - unit.x;
      const dy = goalY - unit.y;
      const len = Math.hypot(dx, dy);
      if (len > 1e-6) {
        moveIntents.set(unit.id, {
          vx: (dx / len) * unit.moveSpeed,
          vy: (dy / len) * unit.moveSpeed,
        });
      } else {
        moveIntents.set(unit.id, { vx: 0, vy: 0 });
      }
    }
  }

  // 2b. Defense Tower attacks
  for (const tower of state.towers) {
    if (tower.hp <= 0) continue;
    if (tower.attackCooldown > 0) {
      tower.attackCooldown = Math.max(0, tower.attackCooldown - dt);
    }
    if (tower.attackCooldown > 0) continue;

    const effTowerRange = getEffectiveAttackRange(tower.range, state, config);
    const towerCritBonus = getPlayerCardBonuses(state.players[tower.side], config).critChanceBonus;
    let nearestEnemy: UnitState | null = null;
    let nearestDist = Infinity;

    for (const u of state.units) {
      if (u.side === tower.side || u.hp <= 0) continue;
      const d = edgeDistance(tower.x, tower.y, tower.radius, u.x, u.y, u.radius);
      if (d <= effTowerRange && d < nearestDist) {
        nearestDist = d;
        nearestEnemy = u;
      }
    }

    if (nearestEnemy) {
      tower.attackCooldown = tower.attackInterval;
      const res = calculateDamage(
        {
          atk: tower.atk,
          damageType: tower.damageType,
          armor: nearestEnemy.armor,
          armorType: nearestEnemy.armorType,
          damageBuffs: eventDamageBuffs,
          critChanceBonus: towerCritBonus,
        },
        config,
        rng
      );
      applyUnitDamageWithShield(nearestEnemy, res.damage);
      if (nearestEnemy.side !== 'neutral') {
        addUltimateGauge(state, nearestEnemy.side, res.damage, config);
      }
      events.push({
        type: 'damage',
        attackerId: tower.id,
        attackerSide: tower.side,
        attackerType: 'tower',
        fromX: tower.x,
        fromY: tower.y,
        targetId: nearestEnemy.id,
        targetKind: 'unit',
        targetSide: nearestEnemy.side,
        toX: nearestEnemy.x,
        toY: nearestEnemy.y,
        amount: res.damage,
        isCrit: res.isCrit,
      });

      if (nearestEnemy.hp <= 0) {
        handleUnitDeath(state, nearestEnemy, tower.side, config, rng, events, unitCounts, pendingSpawns);
      }
    }
  }

  // Remove dead units and destroyed towers; add death-spawned units (e.g. Broodlings)
  if (state.units.some((u) => u.hp <= 0)) {
    state.units = state.units.filter((u) => u.hp > 0);
  }
  if (pendingSpawns.length > 0) {
    for (const s of pendingSpawns) {
      state.units.push(s);
    }
  }
  if (state.towers.some((t) => t.hp <= 0)) {
    state.towers = state.towers.filter((t) => t.hp > 0);
  }

  // 3. Deterministic 2D body-blocking (circle separation) + position integration
  const sepX = new Float64Array(state.units.length);
  const sepY = new Float64Array(state.units.length);
  const sepStrength = config.arena.separationStrength;

  for (let i = 0; i < state.units.length; i++) {
    const a = state.units[i]!;
    for (let j = i + 1; j < state.units.length; j++) {
      const b = state.units[j]!;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const minDist = a.radius + b.radius;
      const distSq = dx * dx + dy * dy;

      if (distSq < minDist * minDist) {
        const dist = Math.sqrt(distSq);
        let nx: number;
        let ny: number;
        if (dist > 1e-6) {
          nx = dx / dist;
          ny = dy / dist;
        } else {
          nx = a.side === b.side ? 0 : a.side === 'left' ? 1 : -1;
          ny = (a.id + b.id) % 2 === 0 ? 1 : -1;
        }
        const overlap = minDist - dist;
        const push = overlap * sepStrength;
        sepX[i]! -= nx * push;
        sepY[i]! -= ny * push;
        sepX[j]! += nx * push;
        sepY[j]! += ny * push;
      }
    }

    // Soft separation from standing defense towers
    for (const t of state.towers) {
      const dx = a.x - t.x;
      const dy = a.y - t.y;
      const minDist = a.radius + t.radius;
      const distSq = dx * dx + dy * dy;
      if (distSq < minDist * minDist) {
        const dist = Math.sqrt(distSq);
        const nx = dist > 1e-6 ? dx / dist : a.side === 'left' ? 1 : -1;
        const ny = dist > 1e-6 ? dy / dist : 0;
        const push = (minDist - dist) * sepStrength;
        sepX[i]! += nx * push;
        sepY[i]! += ny * push;
      }
    }
  }

  const minX = config.arena.leftBaseX + config.arena.baseRadius;
  const maxX = config.arena.rightBaseX - config.arena.baseRadius;
  const halfH = config.arena.laneHalfHeight;

  for (let i = 0; i < state.units.length; i++) {
    const u = state.units[i]!;
    const intent = moveIntents.get(u.id) ?? { vx: 0, vy: 0 };
    u.vx = intent.vx + sepX[i]!;
    u.vy = intent.vy + sepY[i]!;
    u.x += u.vx * dt;
    u.y += u.vy * dt;

    // Clamp to lane bounds
    u.x = Math.max(minX + u.radius, Math.min(maxX - u.radius, u.x));
    u.y = Math.max(-halfH + u.radius, Math.min(halfH - u.radius, u.y));
  }

  // 4. Center Control Point (5s uncontested to capture)
  let leftInCenter = false;
  let rightInCenter = false;
  const crSq = config.arena.centerRadius * config.arena.centerRadius;

  for (const u of state.units) {
    if (u.side === 'neutral') continue;
    const dx = u.x - config.arena.centerX;
    const dy = u.y;
    if (dx * dx + dy * dy <= crSq) {
      if (u.side === 'left') leftInCenter = true;
      else rightInCenter = true;
    }
  }

  const cp = state.centerPoint;
  if (leftInCenter && rightInCenter) {
    cp.contested = true;
  } else if (leftInCenter || rightInCenter) {
    cp.contested = false;
    const occupying: Side = leftInCenter ? 'left' : 'right';
    if (cp.controlledBy === occupying) {
      cp.capturingSide = null;
      cp.captureProgress = 0;
    } else {
      if (cp.capturingSide !== occupying) {
        cp.capturingSide = occupying;
        cp.captureProgress = 0;
      }
      cp.captureProgress += dt;
      if (cp.captureProgress >= config.arena.centerCaptureSeconds) {
        cp.controlledBy = occupying;
        cp.capturingSide = null;
        cp.captureProgress = 0;
        events.push({ type: 'center_captured', side: occupying });
      }
    }
  } else {
    cp.contested = false;
    if (cp.captureProgress > 0) {
      cp.captureProgress = Math.max(
        0,
        cp.captureProgress - config.arena.centerCaptureDecayRate * dt
      );
      if (cp.captureProgress === 0) {
        cp.capturingSide = null;
      }
    }
  }

  // 5. Periodic Income (every 5 seconds)
  state.incomeTimer -= dt;
  if (state.incomeTimer <= 1e-9 && state.winner === null) {
    state.incomeTimer += config.economy.incomeIntervalSeconds;

    const leftPct = state.players.left.baseHp / state.players.left.baseMaxHp;
    const rightPct = state.players.right.baseHp / state.players.right.baseMaxHp;

    const incomeSides: readonly Side[] = state.mode === 'endless' ? ['left'] : ['left', 'right'];
    const goldRushIncomeMult = isBattlefieldEventActive(state, 'gold_rush')
      ? config.wow.events.goldRush.incomeMultiplier
      : 1;
    for (const side of incomeSides) {
      const player = state.players[side];
      const ownPct = side === 'left' ? leftPct : rightPct;
      const enemyPct = side === 'left' ? rightPct : leftPct;
      const inc = calculateIncome(
        {
          mineCount: getMineCount(player),
          race: player.race,
          controlsCenter: cp.controlledBy === side,
          ownBaseHpPct: ownPct,
          enemyBaseHpPct: enemyPct,
        },
        config
      );
      const cardBonuses = getPlayerCardBonuses(player, config);
      const traitIncomeBonus = state.tftEnabled ? getPlayerTraitBonuses(player).incomeBonus : 0;
      const interest = state.tftEnabled ? calculateInterestBonus(player.gold) : 0;
      player.lastInterest = interest;
      const finalAmount = Math.round(
        (inc.amount + interest) * (1 + cardBonuses.incomeBonus + traitIncomeBonus) * goldRushIncomeMult
      );
      player.gold += finalAmount;
      player.lastIncome = finalAmount;
      events.push({
        type: 'income',
        side,
        amount: finalAmount,
        comebackActive: inc.comebackActive,
      });
    }
  }

  state.rngState = rng.getState();
  return events;
}
