import type { SeededRng } from './rng.js';
import type {
  BattlefieldEventState,
  BattlefieldEventType,
  GameConfig,
  GameState,
  PlayerState,
  PowerCardConfig,
  PowerCardTier,
  Side,
  SimEvent,
  UnitState,
} from './types.js';

export const ALL_BATTLEFIELD_EVENTS: readonly BattlefieldEventType[] = [
  'meteor_shower',
  'thick_fog',
  'gold_rush',
  'mana_storm',
];

export interface AggregatedCardBonuses {
  atkBonus: number;
  hpBonus: number;
  moveSpeedBonus: number;
  spawnSpeedBonus: number;
  incomeBonus: number;
  bountyBonus: number;
  critChanceBonus: number;
  unitArmorBonus: number;
  structureArmorBonus: number;
  awakenedChanceBonus: number;
  ultimateChargeBonus: number;
}

export function createBattlefieldEventState(config: GameConfig): BattlefieldEventState {
  return {
    phase: 'idle',
    eventType: null,
    lastEventType: null,
    nextEventAt: config.wow.events.intervalSeconds,
    remainingSeconds: 0,
    meteorTimer: 0,
  };
}

export function getPowerCardById(cardId: string, config: GameConfig): PowerCardConfig | undefined {
  return config.wow.powerCards.cards.find((c) => c.id === cardId);
}

export function getPlayerCardBonuses(
  player: PlayerState,
  config: GameConfig
): AggregatedCardBonuses {
  const bonuses: AggregatedCardBonuses = {
    atkBonus: 0,
    hpBonus: 0,
    moveSpeedBonus: 0,
    spawnSpeedBonus: 0,
    incomeBonus: 0,
    bountyBonus: 0,
    critChanceBonus: 0,
    unitArmorBonus: 0,
    structureArmorBonus: 0,
    awakenedChanceBonus: 0,
    ultimateChargeBonus: 0,
  };

  for (const cardId of player.powerCards) {
    const card = getPowerCardById(cardId, config);
    if (!card) continue;
    const fx = card.effects;
    if (fx.atkBonus) bonuses.atkBonus += fx.atkBonus;
    if (fx.hpBonus) bonuses.hpBonus += fx.hpBonus;
    if (fx.moveSpeedBonus) bonuses.moveSpeedBonus += fx.moveSpeedBonus;
    if (fx.spawnSpeedBonus) bonuses.spawnSpeedBonus += fx.spawnSpeedBonus;
    if (fx.incomeBonus) bonuses.incomeBonus += fx.incomeBonus;
    if (fx.bountyBonus) bonuses.bountyBonus += fx.bountyBonus;
    if (fx.critChanceBonus) bonuses.critChanceBonus += fx.critChanceBonus;
    if (fx.unitArmorBonus) bonuses.unitArmorBonus += fx.unitArmorBonus;
    if (fx.structureArmorBonus) bonuses.structureArmorBonus += fx.structureArmorBonus;
    if (fx.awakenedChanceBonus) bonuses.awakenedChanceBonus += fx.awakenedChanceBonus;
    if (fx.ultimateChargeBonus) bonuses.ultimateChargeBonus += fx.ultimateChargeBonus;
  }

  return bonuses;
}

export function isBattlefieldEventActive(
  state: GameState,
  eventType: BattlefieldEventType
): boolean {
  return (
    state.battlefieldEvent.phase === 'active' && state.battlefieldEvent.eventType === eventType
  );
}

export function getEffectiveAttackRange(
  baseRange: number,
  state: GameState,
  config: GameConfig
): number {
  if (!isBattlefieldEventActive(state, 'thick_fog')) {
    return baseRange;
  }
  const { rangeMultiplier, minEffectiveRange } = config.wow.events.thickFog;
  if (baseRange <= minEffectiveRange) return baseRange;
  return Math.max(minEffectiveRange, baseRange * rangeMultiplier);
}

export function applyUnitDamageWithShield(unit: UnitState, rawDamage: number): number {
  const dmg = Math.max(0, rawDamage);
  if (dmg <= 0) return 0;
  if (unit.shield > 0) {
    const absorbed = Math.min(unit.shield, dmg);
    unit.shield -= absorbed;
    const remainder = dmg - absorbed;
    if (remainder > 0) {
      unit.hp -= remainder;
    }
    return dmg;
  }
  unit.hp -= dmg;
  return dmg;
}

export function addUltimateGauge(
  state: GameState,
  side: Side,
  damageTaken: number,
  config: GameConfig
): void {
  if (damageTaken <= 0) return;
  const player = state.players[side];
  const bonuses = getPlayerCardBonuses(player, config);
  const stormMult = isBattlefieldEventActive(state, 'mana_storm')
    ? config.wow.events.manaStorm.ultimateGainMultiplier
    : 1;
  const gain =
    damageTaken *
    config.wow.ultimates.gaugePerDamageTaken *
    (1 + bonuses.ultimateChargeBonus) *
    stormMult;
  player.ultimateGauge = Math.min(config.wow.ultimates.maxGauge, player.ultimateGauge + gain);
}

export function rollAwakenedSpawn(
  player: PlayerState,
  config: GameConfig,
  rng: SeededRng
): boolean {
  const { baseChance, pityThreshold } = config.wow.awakened;
  const bonuses = getPlayerCardBonuses(player, config);
  const effectiveChance = Math.min(1, baseChance + bonuses.awakenedChanceBonus);

  if (player.nonAwakenedSpawns >= pityThreshold || rng.chance(effectiveChance)) {
    player.nonAwakenedSpawns = 0;
    return true;
  }
  player.nonAwakenedSpawns += 1;
  return false;
}

function pickWeightedTier(
  weights: Record<PowerCardTier, number>,
  rng: SeededRng
): PowerCardTier {
  const total = weights.common + weights.rare + weights.epic;
  let roll = rng.nextFloat() * total;
  for (const tier of ['common', 'rare', 'epic'] as const) {
    roll -= weights[tier];
    if (roll <= 0) return tier;
  }
  return 'common';
}

export function rollPowerCardChoices(
  offerIndex: number,
  config: GameConfig,
  rng: SeededRng
): string[] {
  const { choicesPerOffer, tierWeightsByOffer, cards } = config.wow.powerCards;
  const weights =
    tierWeightsByOffer[Math.min(offerIndex, tierWeightsByOffer.length - 1)] ??
    tierWeightsByOffer[0]!;

  const chosen: string[] = [];
  const chosenSet = new Set<string>();

  for (let i = 0; i < choicesPerOffer; i++) {
    const targetTier = pickWeightedTier(weights, rng);
    let pool = cards.filter((c) => c.tier === targetTier && !chosenSet.has(c.id));
    if (pool.length === 0) {
      pool = cards.filter((c) => !chosenSet.has(c.id));
    }
    if (pool.length === 0) break;
    const pick = pool[rng.nextInt(0, pool.length - 1)]!;
    chosen.push(pick.id);
    chosenSet.add(pick.id);
  }

  return chosen;
}

export function applyPowerCardChoice(
  state: GameState,
  side: Side,
  cardId: string,
  config: GameConfig,
  autoPicked: boolean,
  events: SimEvent[]
): { ok: boolean; reason?: string } {
  const player = state.players[side];
  const offer = player.pendingPowerCardOffer;
  if (!offer) {
    return { ok: false, reason: 'No active power card offer' };
  }
  if (!offer.choices.includes(cardId)) {
    return { ok: false, reason: 'Card not in current offer' };
  }
  const card = getPowerCardById(cardId, config);
  if (!card) {
    return { ok: false, reason: 'Unknown power card' };
  }

  player.powerCards.push(card.id);
  player.pendingPowerCardOffer = null;

  const fx = card.effects;
  if (fx.instantGold && fx.instantGold > 0) {
    player.gold += fx.instantGold;
  }
  if (fx.instantBaseHeal && fx.instantBaseHeal > 0) {
    player.baseHp = Math.min(player.baseMaxHp, player.baseHp + fx.instantBaseHeal);
  }
  if (fx.instantUltimateCharge && fx.instantUltimateCharge > 0) {
    player.ultimateGauge = Math.min(
      config.wow.ultimates.maxGauge,
      player.ultimateGauge + fx.instantUltimateCharge
    );
  }
  if (fx.structureArmorBonus && fx.structureArmorBonus > 0) {
    player.baseArmor += fx.structureArmorBonus;
    for (const tower of state.towers) {
      if (tower.side === side && tower.hp > 0) {
        tower.armor += fx.structureArmorBonus;
      }
    }
  }

  if (state.mode === 'endless' && side === 'left') {
    state.powerCardPaused = false;
  }

  events.push({
    type: 'power_card_chosen',
    side,
    cardId: card.id,
    autoPicked,
  });

  return { ok: true };
}

export function stepPowerCards(
  state: GameState,
  dt: number,
  config: GameConfig,
  rng: SeededRng,
  events: SimEvent[]
): void {
  const pcCfg = config.wow.powerCards;

  // Check if a new Power Card draft should trigger
  if (state.powerCardTriggersFired < pcCfg.triggerSeconds.length) {
    const nextTrigger = pcCfg.triggerSeconds[state.powerCardTriggersFired]!;
    if (state.elapsedSeconds + 1e-9 >= nextTrigger) {
      const offerIndex = state.powerCardTriggersFired;
      state.powerCardTriggersFired += 1;

      const eligibleSides: readonly Side[] =
        state.mode === 'endless' ? ['left'] : ['left', 'right'];

      for (const side of eligibleSides) {
        const player = state.players[side];
        // If a previous offer is somehow still open, auto-pick it first
        if (player.pendingPowerCardOffer && player.pendingPowerCardOffer.choices[0]) {
          applyPowerCardChoice(
            state,
            side,
            player.pendingPowerCardOffer.choices[0],
            config,
            true,
            events
          );
        }

        const choices = rollPowerCardChoices(offerIndex, config, rng);
        const expiresIn = state.mode === 'endless' ? null : pcCfg.skirmishAutoPickSeconds;
        player.pendingPowerCardOffer = {
          offerIndex,
          choices,
          remainingSeconds: expiresIn,
          rerollsRemaining: state.tftEnabled ? 1 : 0,
        };
        if (state.mode === 'endless' && side === 'left') {
          state.powerCardPaused = true;
        }
        events.push({
          type: 'power_card_offered',
          side,
          choices,
          expiresIn,
        });
      }
    }
  }

  // Non-blocking countdown auto-pick in Skirmish / PvP
  if (state.mode !== 'endless') {
    for (const side of ['left', 'right'] as const) {
      const offer = state.players[side].pendingPowerCardOffer;
      if (!offer || offer.remainingSeconds === null) continue;
      offer.remainingSeconds -= dt;
      if (offer.remainingSeconds <= 1e-9 && offer.choices[0]) {
        applyPowerCardChoice(state, side, offer.choices[0], config, true, events);
      }
    }
  }
}

function pickNextBattlefieldEvent(
  lastEvent: BattlefieldEventType | null,
  rng: SeededRng
): BattlefieldEventType {
  const candidates = lastEvent
    ? ALL_BATTLEFIELD_EVENTS.filter((e) => e !== lastEvent)
    : ALL_BATTLEFIELD_EVENTS;
  return candidates[rng.nextInt(0, candidates.length - 1)]!;
}

export function stepBattlefieldEvents(
  state: GameState,
  dt: number,
  config: GameConfig,
  rng: SeededRng,
  events: SimEvent[],
  onEnvironmentalUnitDeath: (deadUnit: UnitState) => void
): void {
  const evCfg = config.wow.events;
  const evState = state.battlefieldEvent;

  if (evState.phase === 'idle') {
    const warnAt = Math.max(0, evState.nextEventAt - evCfg.warningSeconds);
    if (state.elapsedSeconds + 1e-9 >= warnAt) {
      evState.phase = 'warning';
      evState.eventType = pickNextBattlefieldEvent(evState.lastEventType, rng);
      evState.remainingSeconds = Math.max(0, evState.nextEventAt - state.elapsedSeconds);
      events.push({
        type: 'event_warning',
        eventType: evState.eventType,
        startsIn: evState.remainingSeconds,
      });
    }
  } else if (evState.phase === 'warning') {
    evState.remainingSeconds = Math.max(0, evState.nextEventAt - state.elapsedSeconds);
    if (state.elapsedSeconds + 1e-9 >= evState.nextEventAt && evState.eventType) {
      evState.phase = 'active';
      evState.remainingSeconds = evCfg.durationSeconds;
      evState.meteorTimer = 0.5;
      events.push({
        type: 'event_started',
        eventType: evState.eventType,
        duration: evCfg.durationSeconds,
      });
    }
  } else if (evState.phase === 'active') {
    evState.remainingSeconds -= dt;

    if (evState.eventType === 'meteor_shower') {
      evState.meteorTimer -= dt;
      if (evState.meteorTimer <= 1e-9) {
        const ms = evCfg.meteorShower;
        evState.meteorTimer += ms.strikeIntervalSeconds;

        const minX = config.arena.laneLength * ms.minLaneFraction;
        const maxX = config.arena.laneLength * ms.maxLaneFraction;
        const mx = rng.nextRange(minX, maxX);
        const my = rng.nextRange(
          -config.arena.laneHalfHeight * 0.85,
          config.arena.laneHalfHeight * 0.85
        );
        const rSq = ms.radius * ms.radius;
        let hitCount = 0;

        for (const u of state.units) {
          if (u.hp <= 0) continue;
          const dx = u.x - mx;
          const dy = u.y - my;
          if (dx * dx + dy * dy <= rSq) {
            hitCount += 1;
            const prevHp = u.hp;
            applyUnitDamageWithShield(u, ms.damage);
            // Environmental damage cannot steal last-hit recruitment of a neutral Mid Boss
            if (u.isBoss && u.side === 'neutral' && u.hp <= 0) {
              u.hp = 1;
            }
            if (u.side !== 'neutral') {
              addUltimateGauge(state, u.side, ms.damage, config);
            }
            events.push({
              type: 'damage',
              attackerId: 0,
              attackerSide: 'neutral',
              attackerType: 'event',
              fromX: mx,
              fromY: my,
              targetId: u.id,
              targetKind: 'unit',
              targetSide: u.side,
              toX: u.x,
              toY: u.y,
              amount: ms.damage,
              isCrit: false,
            });
            if (prevHp > 0 && u.hp <= 0) {
              onEnvironmentalUnitDeath(u);
            }
          }
        }

        events.push({
          type: 'meteor_strike',
          x: mx,
          y: my,
          radius: ms.radius,
          damage: ms.damage,
          hitCount,
        });
      }
    }

    if (evState.remainingSeconds <= 1e-9 && evState.eventType) {
      const ended = evState.eventType;
      evState.lastEventType = ended;
      evState.phase = 'idle';
      evState.eventType = null;
      evState.remainingSeconds = 0;
      evState.meteorTimer = 0;
      evState.nextEventAt += evCfg.intervalSeconds;
      events.push({
        type: 'event_ended',
        eventType: ended,
      });
    }
  }
}

export function spawnMidBoss(
  state: GameState,
  config: GameConfig,
  events: SimEvent[]
): UnitState {
  const bCfg = config.units.boss;
  const boss: UnitState = {
    id: state.nextEntityId++,
    side: 'neutral',
    type: 'boss',
    x: config.arena.centerX,
    y: 0,
    vx: 0,
    vy: 0,
    radius: bCfg.radius,
    hp: bCfg.hp,
    maxHp: bCfg.hp,
    shield: 0,
    shieldTimer: 0,
    atk: bCfg.atk,
    armor: bCfg.armor,
    armorType: bCfg.armorType,
    damageType: bCfg.damageType,
    range: bCfg.range,
    attackInterval: bCfg.attackInterval,
    attackCooldown: 0,
    moveSpeed: bCfg.moveSpeed,
    bounty: config.wow.midBoss.recruitedBounty,
    awakened: false,
    isBoss: true,
    targetId: null,
  };
  state.units.push(boss);
  events.push({
    type: 'spawn',
    unitId: boss.id,
    side: 'neutral',
    unitType: 'boss',
    x: boss.x,
    y: boss.y,
    isBoss: true,
  });
  events.push({
    type: 'boss_spawned',
    unitId: boss.id,
    x: boss.x,
    y: boss.y,
    hp: boss.maxHp,
  });
  return boss;
}

export function stepMidBossSpawns(
  state: GameState,
  config: GameConfig,
  events: SimEvent[]
): void {
  const times = config.wow.midBoss.spawnTimesSeconds;
  if (state.bossSpawnsFired >= times.length) return;

  const nextSpawnAt = times[state.bossSpawnsFired]!;
  if (state.elapsedSeconds + 1e-9 >= nextSpawnAt) {
    state.bossSpawnsFired += 1;
    const existingNeutralBoss = state.units.some(
      (u) => u.isBoss && u.side === 'neutral' && u.hp > 0
    );
    if (!existingNeutralBoss) {
      spawnMidBoss(state, config, events);
    }
  }
}
