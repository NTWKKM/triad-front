import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG } from '../config.js';
import { applyCommand, createGameState, stepSimulation } from '../simulation.js';
import { getEffectiveAttackRange, spawnMidBoss } from '../wow.js';
import type { GameConfig, SimEvent, UnitState } from '../types.js';

function makeUnit(
  overrides: Partial<UnitState> & { id: number; side: UnitState['side']; type: UnitState['type'] }
): UnitState {
  const cfg = DEFAULT_GAME_CONFIG.units[overrides.type];
  return {
    x: 30,
    y: 0,
    vx: 0,
    vy: 0,
    radius: cfg.radius,
    hp: cfg.hp,
    maxHp: cfg.hp,
    shield: 0,
    shieldTimer: 0,
    atk: cfg.atk,
    armor: cfg.armor,
    armorType: cfg.armorType,
    damageType: cfg.damageType,
    range: cfg.range,
    attackInterval: cfg.attackInterval,
    attackCooldown: 0,
    moveSpeed: cfg.moveSpeed,
    bounty: cfg.bounty,
    awakened: false,
    isBoss: false,
    targetId: null,
    ...overrides,
  };
}

describe('Phase 4: Wow Factors (Events, Power Cards, Awakened, Mid Boss, Ultimates)', () => {
  it('triggers Battlefield Event warning at 75s, activates at 90s, and ends at 115s', () => {
    const state = createGameState({ seed: 101, mode: 'skirmish' });
    const events: SimEvent[] = [];

    // Advance 75s (1500 ticks)
    for (let t = 0; t < 1500; t++) {
      events.push(...stepSimulation(state, DEFAULT_GAME_CONFIG));
    }
    expect(state.battlefieldEvent.phase).toBe('warning');
    expect(state.battlefieldEvent.eventType).not.toBeNull();
    expect(events.some((e) => e.type === 'event_warning')).toBe(true);

    // Advance 15s more -> 90s (active)
    for (let t = 0; t < 300; t++) {
      events.push(...stepSimulation(state, DEFAULT_GAME_CONFIG));
    }
    expect(state.battlefieldEvent.phase).toBe('active');
    expect(events.some((e) => e.type === 'event_started')).toBe(true);

    // Advance 25s more -> 115s (ended, next scheduled at 180s)
    for (let t = 0; t < 500; t++) {
      events.push(...stepSimulation(state, DEFAULT_GAME_CONFIG));
    }
    expect(state.battlefieldEvent.phase).toBe('idle');
    expect(state.battlefieldEvent.nextEventAt).toBe(180);
    expect(events.some((e) => e.type === 'event_ended')).toBe(true);
  });

  it('applies Meteor Shower, Thick Fog, Gold Rush, and Mana Storm effects accurately', () => {
    // 1. Thick Fog reduces ranged attack range to 60% (min 1.0)
    const fogState = createGameState({ seed: 7 });
    fogState.battlefieldEvent.phase = 'active';
    fogState.battlefieldEvent.eventType = 'thick_fog';
    expect(getEffectiveAttackRange(5, fogState, DEFAULT_GAME_CONFIG)).toBeCloseTo(3.0, 5);
    expect(getEffectiveAttackRange(1, fogState, DEFAULT_GAME_CONFIG)).toBe(1.0);

    // 2. Gold Rush boosts periodic income by x1.5
    const goldState = createGameState({ seed: 7 });
    goldState.battlefieldEvent.phase = 'active';
    goldState.battlefieldEvent.eventType = 'gold_rush';
    goldState.battlefieldEvent.remainingSeconds = 20;
    let goldRushIncome = 0;
    for (let t = 0; t < 100; t++) {
      const evs = stepSimulation(goldState, DEFAULT_GAME_CONFIG);
      for (const e of evs) {
        if (e.type === 'income' && e.side === 'left') goldRushIncome = e.amount;
      }
    }
    // Base income 50 * 1.5 = 75
    expect(goldRushIncome).toBe(75);

    // 3. Meteor Shower strikes units and emits meteor_strike
    const meteorState = createGameState({ seed: 12 });
    meteorState.battlefieldEvent.phase = 'active';
    meteorState.battlefieldEvent.eventType = 'meteor_shower';
    meteorState.battlefieldEvent.remainingSeconds = 10;
    meteorState.battlefieldEvent.meteorTimer = 0.05;
    const evs = stepSimulation(meteorState, DEFAULT_GAME_CONFIG);
    expect(evs.some((e) => e.type === 'meteor_strike')).toBe(true);

    // 4. Mana Storm doubles ultimate gauge gain from damage taken
    const normalState = createGameState({ seed: 3 });
    const stormState = createGameState({ seed: 3 });
    stormState.battlefieldEvent.phase = 'active';
    stormState.battlefieldEvent.eventType = 'mana_storm';
    stormState.battlefieldEvent.remainingSeconds = 20;

    for (const s of [normalState, stormState]) {
      s.units.push(
        makeUnit({ id: 100, side: 'left', type: 'tank', x: 30, y: 0, hp: 500, maxHp: 500 }),
        makeUnit({ id: 101, side: 'right', type: 'melee', x: 31.5, y: 0, hp: 500, maxHp: 500 })
      );
      stepSimulation(s, DEFAULT_GAME_CONFIG);
    }
    expect(stormState.players.left.ultimateGauge).toBeGreaterThan(
      normalState.players.left.ultimateGauge * 2.2
    );
  });

  it('offers 3 Power Cards at 2m: pauses Endless until chosen, auto-picks after 15s in Skirmish', () => {
    expect(DEFAULT_GAME_CONFIG.wow.powerCards.cards.length).toBe(15);

    // Endless mode pauses at 120s
    const endlessState = createGameState({ seed: 42, mode: 'endless' });
    endlessState.tick = 119 * 20;
    endlessState.elapsedSeconds = 119;
    for (let t = 0; t < 25; t++) {
      stepSimulation(endlessState, DEFAULT_GAME_CONFIG);
    }
    expect(endlessState.powerCardPaused).toBe(true);
    expect(endlessState.players.left.pendingPowerCardOffer?.choices.length).toBe(3);

    const pausedTick = endlessState.tick;
    stepSimulation(endlessState, DEFAULT_GAME_CONFIG);
    expect(endlessState.tick).toBe(pausedTick); // Frozen while awaiting choice

    const pickId = endlessState.players.left.pendingPowerCardOffer!.choices[0]!;
    const res = applyCommand(endlessState, {
      type: 'choose_power_card',
      side: 'left',
      cardId: pickId,
    });
    expect(res.ok).toBe(true);
    expect(endlessState.powerCardPaused).toBe(false);
    expect(endlessState.players.left.powerCards).toContain(pickId);

    stepSimulation(endlessState, DEFAULT_GAME_CONFIG);
    expect(endlessState.tick).toBe(pausedTick + 1); // Resumed!

    // Skirmish mode does NOT pause and auto-picks after 15s
    const skirmishState = createGameState({ seed: 42, mode: 'skirmish' });
    skirmishState.tick = 119 * 20;
    skirmishState.elapsedSeconds = 119;
    for (let t = 0; t < 25; t++) {
      stepSimulation(skirmishState, DEFAULT_GAME_CONFIG);
    }
    expect(skirmishState.powerCardPaused).toBe(false);
    expect(skirmishState.players.left.pendingPowerCardOffer?.remainingSeconds).toBeGreaterThan(0);

    // Advance 15s (300 ticks) -> auto-picked
    for (let t = 0; t < 310; t++) {
      stepSimulation(skirmishState, DEFAULT_GAME_CONFIG);
    }
    expect(skirmishState.players.left.pendingPowerCardOffer).toBeNull();
    expect(skirmishState.players.left.powerCards.length).toBe(1);
    expect(skirmishState.players.right.powerCards.length).toBe(1);
  });

  it('guarantees an Awakened Unit on the 61st spawn after 60 non-awakened spawns (HP x3, ATK x2)', () => {
    const cfg: GameConfig = structuredClone(DEFAULT_GAME_CONFIG);
    cfg.wow.awakened.baseChance = 0; // Disable random rolls to isolate pity counter

    const state = createGameState({ seed: 9, config: cfg });
    applyCommand(state, { type: 'build', side: 'left', buildingType: 'melee' }, cfg);
    state.players.left.nonAwakenedSpawns = 60; // Next spawn is #61

    const events: SimEvent[] = [];
    for (let t = 0; t < 40; t++) {
      events.push(...stepSimulation(state, cfg));
    }

    const awakenedUnit = state.units.find((u) => u.side === 'left' && u.awakened);
    expect(awakenedUnit).toBeDefined();
    expect(awakenedUnit!.maxHp).toBe(cfg.units.melee.hp * 3);
    expect(awakenedUnit!.atk).toBe(cfg.units.melee.atk * 2);
    expect(state.players.left.nonAwakenedSpawns).toBe(0);
    expect(events.some((e) => e.type === 'unit_awakened')).toBe(true);
  });

  it('spawns neutral Mid Boss at 7m and recruits it at full HP for the last-hitting team', () => {
    const state = createGameState({ seed: 55, mode: 'skirmish' });
    state.tick = 419 * 20;
    state.elapsedSeconds = 419;

    const events: SimEvent[] = [];
    for (let t = 0; t < 25; t++) {
      events.push(...stepSimulation(state, DEFAULT_GAME_CONFIG));
    }

    const boss = state.units.find((u) => u.isBoss);
    expect(boss).toBeDefined();
    expect(boss!.side).toBe('neutral');
    expect(events.some((e) => e.type === 'boss_spawned')).toBe(true);

    // Drop boss to 1 HP and place a left-side unit in range to deliver the last hit
    boss!.hp = 1;
    state.units.push(
      makeUnit({
        id: 999,
        side: 'left',
        type: 'titan',
        x: boss!.x - 2.0,
        y: 0,
        atk: 120,
      })
    );

    const recruitEvents = stepSimulation(state, DEFAULT_GAME_CONFIG);
    expect(recruitEvents.some((e) => e.type === 'boss_recruited' && e.side === 'left')).toBe(true);
    expect(boss!.side).toBe('left');
    expect(boss!.hp).toBe(boss!.maxHp); // Recruited at FULL HP!

    // Also verify environmental meteor cannot recruit/kill a neutral boss
    const envState = createGameState({ seed: 56 });
    const neutralBoss = spawnMidBoss(envState, DEFAULT_GAME_CONFIG, []);
    neutralBoss.hp = 10;
    envState.battlefieldEvent.phase = 'active';
    envState.battlefieldEvent.eventType = 'meteor_shower';
    envState.battlefieldEvent.remainingSeconds = 5;
    envState.battlefieldEvent.meteorTimer = 0.01;
    stepSimulation(envState, DEFAULT_GAME_CONFIG);
    expect(neutralBoss.hp).toBeGreaterThanOrEqual(1);
    expect(neutralBoss.side).toBe('neutral');
  });

  it('executes all 3 Race Ultimates at Tech 3 + 100% gauge (Human shield, Swarm revive, Mech laser)', () => {
    // 1. Human: Aegis Bulwark (60% max HP shield for 8s)
    const humanState = createGameState({ seed: 1, leftRace: 'human', rightRace: 'swarm' });
    const hUnit = makeUnit({ id: 50, side: 'left', type: 'tank', x: 20, y: 0, hp: 350, maxHp: 350 });
    humanState.units.push(hUnit);
    humanState.players.left.ultimateGauge = 100;

    // Blocked before Tech 3
    expect(applyCommand(humanState, { type: 'cast_ultimate', side: 'left' }).ok).toBe(false);

    humanState.players.left.techLevel = 3;
    const hRes = applyCommand(humanState, { type: 'cast_ultimate', side: 'left' });
    expect(hRes.ok).toBe(true);
    expect(humanState.players.left.ultimateGauge).toBe(0);
    expect(hUnit.shield).toBe(Math.round(350 * 0.6)); // 210
    expect(hUnit.shieldTimer).toBe(8);

    // Shield expires after 8s
    for (let t = 0; t < 161; t++) {
      stepSimulation(humanState, DEFAULT_GAME_CONFIG);
    }
    expect(hUnit.shield).toBe(0);

    // 2. Swarm: Hive Resurrection (revives up to 12 allied units from last 15s at 50% HP)
    const swarmState = createGameState({ seed: 2, leftRace: 'swarm', rightRace: 'human' });
    swarmState.elapsedSeconds = 50;
    swarmState.players.left.techLevel = 3;
    swarmState.players.left.ultimateGauge = 100;
    for (let i = 0; i < 15; i++) {
      swarmState.players.left.recentDeaths.push({
        unitType: 'melee',
        maxHp: 100,
        atk: 15,
        armor: 0,
        moveSpeed: 3,
        radius: 0.5,
        bounty: 5,
        awakened: false,
        x: 25,
        y: 0,
        diedAt: 45,
      });
    }
    const sRes = applyCommand(swarmState, { type: 'cast_ultimate', side: 'left' });
    expect(sRes.ok).toBe(true);
    const revived = swarmState.units.filter((u) => u.side === 'left');
    expect(revived.length).toBe(12);
    expect(revived[0]!.hp).toBe(50);

    // 3. Mech: Orbital Laser (250 dmg to all enemy units, does NOT damage enemy base)
    const mechState = createGameState({ seed: 3, leftRace: 'mech', rightRace: 'human' });
    mechState.players.left.techLevel = 3;
    mechState.players.left.ultimateGauge = 100;
    const enemyTank = makeUnit({ id: 70, side: 'right', type: 'tank', x: 40, y: 0, hp: 350, maxHp: 350 });
    const enemyMelee = makeUnit({ id: 71, side: 'right', type: 'melee', x: 35, y: 0, hp: 120, maxHp: 120 });
    mechState.units.push(enemyTank, enemyMelee);
    const rightBaseHpBefore = mechState.players.right.baseHp;

    const mRes = applyCommand(mechState, { type: 'cast_ultimate', side: 'left' });
    expect(mRes.ok).toBe(true);
    expect(enemyTank.hp).toBe(100); // 350 - 250
    expect(mechState.units.some((u) => u.id === 71)).toBe(false); // 120 - 250 -> killed
    expect(mechState.players.right.baseHp).toBe(rightBaseHpBefore); // Base untouched!
  });
});
