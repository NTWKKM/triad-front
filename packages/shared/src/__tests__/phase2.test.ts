import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG } from '../config.js';
import { applyCommand, createGameState, stepSimulation } from '../simulation.js';
import type { UnitState } from '../types.js';

function makeUnit(overrides: Partial<UnitState> & { id: number; side: 'left' | 'right'; type: UnitState['type'] }): UnitState {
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

describe('Phase 2: Races, Tech 1–3, Lv2, Towers, and Special Units', () => {
  it('applies race passives for Human, Swarm, and Mech (including Mech armor on base & tower)', () => {
    const humanState = createGameState({ seed: 1, leftRace: 'human', rightRace: 'swarm' });
    const mechState = createGameState({ seed: 1, leftRace: 'mech', rightRace: 'human' });

    // Base armor: Human = 20, Swarm = 20, Mech = 20 + 15 = 35
    expect(humanState.players.left.baseArmor).toBe(20);
    expect(humanState.players.right.baseArmor).toBe(20);
    expect(mechState.players.left.baseArmor).toBe(35);

    // Human mine income +15%: 1 mine -> round(50 + 15 * 1.15) = 67
    applyCommand(humanState, { type: 'build', side: 'left', buildingType: 'mine' });
    let humanIncome = 0;
    for (let t = 0; t < 100; t++) {
      const evs = stepSimulation(humanState, DEFAULT_GAME_CONFIG);
      for (const e of evs) {
        if (e.type === 'income' && e.side === 'left') humanIncome = e.amount;
      }
    }
    expect(humanIncome).toBe(67);

    // Swarm: faster spawn speed (12 / spawnSpeedMultiplier), -15% HP (round(220 * 0.85) = 187)
    const swarmState = createGameState({ seed: 2, leftRace: 'swarm' });
    applyCommand(swarmState, { type: 'build', side: 'left', buildingType: 'melee' });
    for (let t = 0; t < 35; t++) stepSimulation(swarmState, DEFAULT_GAME_CONFIG);
    expect(swarmState.units).toHaveLength(1);
    expect(swarmState.units[0]!.maxHp).toBe(187);
    const expectedSwarmInterval =
      DEFAULT_GAME_CONFIG.units.melee.spawnInterval /
      DEFAULT_GAME_CONFIG.races.swarm.spawnSpeedMultiplier;
    expect(swarmState.players.left.buildings[0]!.spawnTimer).toBeCloseTo(
      expectedSwarmInterval - 0.25,
      1
    );

    // Mech: +15 armor on units (10 + 15 = 25) & towers (20 + 15 = 35), -10% spawn speed (12 / 0.9 = 13.333s)
    mechState.players.left.techLevel = 2;
    mechState.players.left.gold = 1000;
    applyCommand(mechState, { type: 'build', side: 'left', buildingType: 'melee' });
    applyCommand(mechState, { type: 'build', side: 'left', buildingType: 'tower' });
    expect(mechState.towers).toHaveLength(1);
    expect(mechState.towers[0]!.armor).toBe(35);

    for (let t = 0; t < 30; t++) stepSimulation(mechState, DEFAULT_GAME_CONFIG);
    const mechUnit = mechState.units.find((u) => u.side === 'left');
    expect(mechUnit).toBeDefined();
    expect(mechUnit!.armor).toBe(25);
    const mechBarracks = mechState.players.left.buildings.find((b) => b.type === 'melee')!;
    const expectedMechInterval =
      DEFAULT_GAME_CONFIG.units.melee.spawnInterval /
      DEFAULT_GAME_CONFIG.races.mech.spawnSpeedMultiplier;
    expect(mechBarracks.spawnTimer).toBeCloseTo(expectedMechInterval, 2);
  });

  it('upgrades Tech 1 -> 2 -> 3 with timers, slot expansion, and +deltaMaxHp to current base HP', () => {
    const state = createGameState({ seed: 10 });
    state.players.left.gold = 2000;
    // Simulate damaged base before Tech 2
    state.players.left.baseHp = 2200;

    // Start Tech 2 (400g, 30s)
    const t2Res = applyCommand(state, { type: 'upgrade_tech', side: 'left' });
    expect(t2Res.ok).toBe(true);
    expect(state.players.left.gold).toBe(1600);
    expect(state.players.left.techUpgrade?.targetTech).toBe(2);

    // Cannot queue another tech upgrade while in progress
    expect(applyCommand(state, { type: 'upgrade_tech', side: 'left' }).ok).toBe(false);

    // Advance 30s (600 ticks)
    let upgradedTo2 = false;
    for (let t = 0; t < 600; t++) {
      const evs = stepSimulation(state, DEFAULT_GAME_CONFIG);
      if (evs.some((e) => e.type === 'tech_upgraded' && e.side === 'left' && e.techLevel === 2)) {
        upgradedTo2 = true;
      }
    }
    expect(upgradedTo2).toBe(true);
    expect(state.players.left.techLevel).toBe(2);
    expect(state.players.left.maxSlots).toBe(10);
    expect(state.players.left.baseMaxHp).toBe(4500);
    // 2200 + (4500 - 3000) = 3700
    expect(state.players.left.baseHp).toBe(3700);
    expect(state.players.left.techUpgrade).toBeNull();

    // Start Tech 3 (900g, 45s)
    const t3Res = applyCommand(state, { type: 'upgrade_tech', side: 'left' });
    expect(t3Res.ok).toBe(true);
    for (let t = 0; t < 900; t++) {
      stepSimulation(state, DEFAULT_GAME_CONFIG);
    }
    expect(state.players.left.techLevel).toBe(3);
    expect(state.players.left.maxSlots).toBe(12);
    expect(state.players.left.baseMaxHp).toBe(6500);
    // 3700 + (6500 - 4500) = 5700
    expect(state.players.left.baseHp).toBe(5700);

    // Cannot upgrade past Tech 3
    expect(applyCommand(state, { type: 'upgrade_tech', side: 'left' }).ok).toBe(false);
  });

  it('supports Lv2 spawner upgrades (+40% HP & ATK, 60% sell refund) and blocks Mine/Tower upgrades', () => {
    const state = createGameState({ seed: 20 });
    state.players.left.gold = 2000;
    const barracksRes = applyCommand(state, { type: 'build', side: 'left', buildingType: 'melee' });
    const mineRes = applyCommand(state, { type: 'build', side: 'left', buildingType: 'mine' });

    // Blocked at Tech 1
    expect(
      applyCommand(state, { type: 'upgrade_building', side: 'left', buildingId: barracksRes.buildingId! }).ok
    ).toBe(false);

    // Unlock Tech 2
    state.players.left.techLevel = 2;
    const towerRes = applyCommand(state, { type: 'build', side: 'left', buildingType: 'tower' });

    // Mine & Tower cannot upgrade to Lv2
    expect(
      applyCommand(state, { type: 'upgrade_building', side: 'left', buildingId: mineRes.buildingId! }).ok
    ).toBe(false);
    expect(
      applyCommand(state, { type: 'upgrade_building', side: 'left', buildingId: towerRes.buildingId! }).ok
    ).toBe(false);

    // Barracks upgrades to Lv2 for 100g (total invested = 200g)
    const goldBefore = state.players.left.gold;
    const upRes = applyCommand(state, {
      type: 'upgrade_building',
      side: 'left',
      buildingId: barracksRes.buildingId!,
    });
    expect(upRes.ok).toBe(true);
    expect(state.players.left.gold).toBe(goldBefore - 100);

    // Spawned melee unit has +40% HP (308) and +40% ATK (31)
    for (let t = 0; t < 35; t++) stepSimulation(state, DEFAULT_GAME_CONFIG);
    const unit = state.units.find((u) => u.side === 'left' && u.type === 'melee');
    expect(unit).toBeDefined();
    expect(unit!.maxHp).toBe(Math.round(220 * 1.4));
    expect(unit!.atk).toBe(Math.round(22 * 1.4));

    // Selling Lv2 barracks refunds 60% of 200g = 120g
    const sellRes = applyCommand(state, {
      type: 'sell',
      side: 'left',
      buildingId: barracksRes.buildingId!,
    });
    expect(sellRes.ok).toBe(true);
    expect(sellRes.refund).toBe(120);
  });

  it('fires Defense Towers, destroys them, frees build slots, and prioritizes structures for Siege', () => {
    const state = createGameState({ seed: 30 });
    state.players.right.techLevel = 2;
    state.players.right.gold = 1000;

    const towerRes = applyCommand(state, { type: 'build', side: 'right', buildingType: 'tower' });
    expect(towerRes.ok).toBe(true);
    expect(state.towers).toHaveLength(1);
    expect(state.players.right.buildings).toHaveLength(1);

    const tower = state.towers[0]!;
    // Place a Siege unit in range of BOTH a closer enemy melee unit and the enemy tower
    const siege = makeUnit({ id: 900, side: 'left', type: 'siege', x: tower.x - 5.5, y: 0 });
    const enemyMelee = makeUnit({ id: 901, side: 'right', type: 'melee', x: tower.x - 3.5, y: 0 });
    state.units.push(siege, enemyMelee);

    const evs1 = stepSimulation(state, DEFAULT_GAME_CONFIG);
    // Siege must target the tower (not the closer melee unit)
    const siegeHit = evs1.find((e) => e.type === 'damage' && e.attackerId === siege.id);
    expect(siegeHit).toBeDefined();
    if (siegeHit?.type === 'damage') {
      expect(siegeHit.targetKind).toBe('tower');
      expect(siegeHit.targetId).toBe(tower.id);
    }

    // Tower must fire back at the Siege unit
    const towerHit = evs1.find((e) => e.type === 'damage' && e.attackerType === 'tower');
    expect(towerHit).toBeDefined();

    // Lower tower HP so next siege shot destroys it and frees the right player's build slot
    tower.hp = 10;
    siege.attackCooldown = 0;
    const evs2 = stepSimulation(state, DEFAULT_GAME_CONFIG);
    expect(evs2.some((e) => e.type === 'tower_destroyed' && e.towerId === tower.id)).toBe(true);
    expect(state.towers).toHaveLength(0);
    expect(state.players.right.buildings).toHaveLength(0);
  });

  it('heals nearby allies with Paladin aura (20 HP/s, r=2.5, no self-heal, stacks)', () => {
    const state = createGameState({ seed: 40, leftRace: 'human' });
    const paladin1 = makeUnit({ id: 100, side: 'left', type: 'paladin', x: 25, y: 0, hp: 300 });
    const allyNear = makeUnit({ id: 101, side: 'left', type: 'melee', x: 26.5, y: 0, hp: 100 });
    const allyFar = makeUnit({ id: 102, side: 'left', type: 'melee', x: 30, y: 0, hp: 100 });
    state.units.push(paladin1, allyNear, allyFar);

    // 1 second (20 ticks) with 1 Paladin -> allyNear +20 HP, paladin1 unchanged (no self-heal), allyFar unchanged
    for (let t = 0; t < 20; t++) {
      // Keep them pinned at test positions to isolate aura math
      paladin1.x = 25; paladin1.y = 0;
      allyNear.x = 26.5; allyNear.y = 0;
      allyFar.x = 30; allyFar.y = 0;
      stepSimulation(state, DEFAULT_GAME_CONFIG);
    }

    expect(allyNear.hp).toBeCloseTo(120, 5);
    expect(paladin1.hp).toBe(300);
    expect(allyFar.hp).toBe(100);

    // Add a second Paladin -> aura stacks to 40 HP/s (20 HP/s each) and they heal each other!
    const paladin2 = makeUnit({ id: 103, side: 'left', type: 'paladin', x: 25.5, y: 0.5, hp: 300 });
    state.units.push(paladin2);

    for (let t = 0; t < 20; t++) {
      paladin1.x = 25; paladin1.y = 0;
      paladin2.x = 25.5; paladin2.y = 0.5;
      allyNear.x = 26.5; allyNear.y = 0;
      stepSimulation(state, DEFAULT_GAME_CONFIG);
    }

    expect(allyNear.hp).toBeCloseTo(160, 5); // 120 + 40
    expect(paladin1.hp).toBeCloseTo(320, 5); // healed by paladin2 only
    expect(paladin2.hp).toBeCloseTo(320, 5); // healed by paladin1 only
  });

  it('splits Swarm Broodmother into 6 Broodlings on death', () => {
    const state = createGameState({ seed: 50, leftRace: 'swarm', rightRace: 'human' });
    const broodmother = makeUnit({ id: 200, side: 'left', type: 'broodmother', x: 30, y: 0, hp: 1 });
    const killer = makeUnit({ id: 201, side: 'right', type: 'melee', x: 31.2, y: 0 });
    state.units.push(broodmother, killer);

    stepSimulation(state, DEFAULT_GAME_CONFIG);

    const broodlings = state.units.filter((u) => u.side === 'left' && u.type === 'broodling');
    expect(broodlings).toHaveLength(6);
    expect(broodlings[0]!.maxHp).toBe(45);
    expect(broodlings[0]!.atk).toBe(10);
    expect(broodlings[0]!.bounty).toBe(1);
  });

  it('deals Titan AoE splash (r=2.0) full damage to nearby enemies only', () => {
    const state = createGameState({ seed: 60, leftRace: 'mech', rightRace: 'human' });
    const titan = makeUnit({ id: 300, side: 'left', type: 'titan', x: 25, y: 0 });
    const primary = makeUnit({ id: 301, side: 'right', type: 'melee', x: 29, y: 0 });
    const splashVictim = makeUnit({ id: 302, side: 'right', type: 'melee', x: 30.2, y: 0.5 }); // dist ~1.3 <= 2.0
    const safeEnemy = makeUnit({ id: 303, side: 'right', type: 'melee', x: 33, y: 0 }); // dist 4.0 > 2.0
    state.units.push(titan, primary, splashVictim, safeEnemy);

    const evs = stepSimulation(state, DEFAULT_GAME_CONFIG);
    expect(evs.some((e) => e.type === 'splash' && e.side === 'left')).toBe(true);
    expect(primary.hp).toBeLessThan(primary.maxHp);
    expect(splashVictim.hp).toBeLessThan(splashVictim.maxHp);
    expect(safeEnemy.hp).toBe(safeEnemy.maxHp);
  });
});
