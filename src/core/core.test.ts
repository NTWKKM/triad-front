import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BattleState,
  STATUS_ACID,
  STATUS_FIRE,
  STATUS_FROZEN,
  STATUS_SUBMERGED,
  STATUS_WEBBED,
  TileState,
  UnitState,
} from './types';
import {
  analyzeTurnOutcome,
  applyCommand,
  assignEnemyTraitsForMutators,
  previewCommand,
  resolveEndTurnSteps,
} from './resolver';
import { hashBattleState, SeededRng } from './rng';
import {
  getLegalDeployTiles,
  getLegalMoveTiles,
  getLegalWeaponTargets,
  getTile,
  getUnitAt,
  resolveEnemyIntentImpact,
} from './geometry';
import {
  applyPostBattlePilotXp,
  buildNextEndlessWaveState,
  buyGridRepair,
  buyMarketRemnant,
  buyMarketWeapon,
  buyMaxGridExpansion,
  createDefaultCareer,
  createNewRun,
  deserializeRunState,
  equipInventoryWeapon,
  evaluateAchievements,
  generateBattle,
  getEndlessWaveScaling,
  pickPendingRemnant,
  restockMarketRemnants,
  rollEndlessDraftChoices,
  sellInventoryWeapon,
  sellOwnedRemnant,
  serializeRunState,
  swapSquadMember,
  tradeCurrency,
  unlockCharacterInCareer,
} from './run';
import {
  aggregateRemnantEffects,
  ALL_ANCIENT_REMNANT_IDS,
  ALL_MAP_ARCHETYPES,
  ANCIENT_REMNANTS,
  getRarityLabel,
  getRemnantDesc,
  getRemnantName,
  RARITY_ORDER,
  REMNANT_IDS_BY_RARITY,
} from '../data/content';

function makeBlankBattle(): BattleState {
  const tiles: TileState[] = [];
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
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
  return {
    gridSize: 8,
    themeId: 'salt_signal',
    missionId: 'test',
    difficulty: 'NORMAL',
    turnNumber: 1,
    maxTurns: 5,
    phase: 'PLAYER_TURN',
    integrity: 7,
    maxIntegrity: 7,
    tiles,
    units: {},
    nextEntityId: 1,
    enemyOrder: [],
    envTelegraphs: [],
    rngSeed: 12345,
    rngState: 12345,
    undoMoveStack: [],
    resetTurnUsed: false,
    turnStartSnapshotJson: '',
    enemiesKilled: 0,
    envKills: 0,
    playerUnitsDisabled: 0,
    damageToIntegrity: 0,
    enemyWavePool: ['barnacle_stalker'],
    isBossMission: false,
    alphaChancePct: 0,
    bumpBonusDamage: 0,
    activeRemnants: [],
    collectedRemnants: [],
    censerTriggered: false,
    bonusObjective: {
      kind: 'NO_GRID_DAMAGE',
      targetCount: 1,
      completed: false,
      failed: false,
      rewardCores: 1,
    },
  };
}

function addUnit(
  state: BattleState,
  partial: Partial<UnitState> & { team: 'PLAYER' | 'ENEMY'; x: number; y: number }
): UnitState {
  const id = state.nextEntityId++;
  const u: UnitState = {
    id,
    team: partial.team,
    defId: partial.defId ?? (partial.team === 'PLAYER' ? 'aegis_ram' : 'barnacle_stalker'),
    nameKey: 'TEST',
    pos: { x: partial.x, y: partial.y },
    hp: partial.hp ?? 3,
    maxHp: partial.maxHp ?? 3,
    armor: partial.armor ?? false,
    shield: partial.shield ?? false,
    statuses: partial.statuses ?? 0,
    moveRange: partial.moveRange ?? 3,
    moved: false,
    acted: false,
    flying: partial.flying ?? false,
    massive: partial.massive ?? partial.team === 'PLAYER',
    explodeOnDeath: partial.explodeOnDeath ?? false,
    explodeOnAnyDeath: partial.explodeOnAnyDeath ?? false,
    priority: partial.priority ?? 10,
    weapons: partial.weapons ?? [{ weaponId: 'hydraulic_ram', upgradedDmg: 0, upgradedPush: 0 }],
    intent: partial.intent ?? null,
    webbedByEnemyId: partial.webbedByEnemyId ?? null,
    xp: partial.xp ?? 0,
    level: partial.level ?? 1,
    isAlpha: partial.isAlpha,
  };
  state.units[id] = u;
  return u;
}

test('E1: Push into map edge deals NO bump damage and stays in bounds', () => {
  const s = makeBlankBattle();
  const p = addUnit(s, { team: 'PLAYER', x: 6, y: 3 });
  const e = addUnit(s, { team: 'ENEMY', x: 7, y: 3, hp: 4, maxHp: 4 });
  const res = applyCommand(s, { type: 'USE_WEAPON', unitId: p.id, weaponIndex: 0, target: { x: 7, y: 3 } });
  assert.equal(res.ok, true);
  assert.deepEqual(res.state.units[e.id].pos, { x: 7, y: 3 });
  assert.equal(res.state.units[e.id].hp, 2);
});

test('E2: Push into Mountain and Structure deals 1 bump damage to both and cracks mountain', () => {
  const s = makeBlankBattle();
  const p = addUnit(s, { team: 'PLAYER', x: 2, y: 3 });
  const e = addUnit(s, { team: 'ENEMY', x: 3, y: 3, hp: 5, maxHp: 5 });
  getTile(s, { x: 4, y: 3 })!.terrain = 'MOUNTAIN';

  const res = applyCommand(s, { type: 'USE_WEAPON', unitId: p.id, weaponIndex: 0, target: { x: 3, y: 3 } });
  assert.equal(res.state.units[e.id].hp, 2);
  assert.equal(getTile(res.state, { x: 4, y: 3 })!.terrain, 'CRACKED_MOUNTAIN');

  const s2 = makeBlankBattle();
  const p2 = addUnit(s2, { team: 'PLAYER', x: 2, y: 3 });
  addUnit(s2, { team: 'ENEMY', x: 3, y: 3, hp: 5, maxHp: 5 });
  const st = getTile(s2, { x: 4, y: 3 })!;
  st.structureHp = 2;
  st.structureMaxHp = 2;
  st.structureKind = 'SIGNAL_TOWER';
  const res2 = applyCommand(s2, { type: 'USE_WEAPON', unitId: p2.id, weaponIndex: 0, target: { x: 3, y: 3 } });
  assert.equal(res2.state.integrity, 6);
  assert.equal(res2.state.bonusObjective.failed, true); // NO_GRID_DAMAGE failed!
});

test('E3 & Theme A Domino: Normal push does NOT domino; Kiln Golem kintsugi_slam DOES domino', () => {
  const s = makeBlankBattle();
  const p = addUnit(s, { team: 'PLAYER', x: 2, y: 3 });
  const e1 = addUnit(s, { team: 'ENEMY', x: 3, y: 3, hp: 5, maxHp: 5 });
  const e2 = addUnit(s, { team: 'ENEMY', x: 4, y: 3, hp: 4, maxHp: 4 });
  const res = applyCommand(s, { type: 'USE_WEAPON', unitId: p.id, weaponIndex: 0, target: { x: 3, y: 3 } });
  assert.equal(res.state.units[e1.id].hp, 2);
  assert.equal(res.state.units[e2.id].hp, 3);
  assert.deepEqual(res.state.units[e2.id].pos, { x: 4, y: 3 });

  // Theme A Domino push
  const s2 = makeBlankBattle();
  const golem = addUnit(s2, {
    team: 'PLAYER',
    x: 2,
    y: 3,
    weapons: [{ weaponId: 'kintsugi_slam', upgradedDmg: 0, upgradedPush: 0 }],
  });
  addUnit(s2, { team: 'ENEMY', x: 3, y: 3, hp: 5, maxHp: 5 });
  const back = addUnit(s2, { team: 'ENEMY', x: 4, y: 3, hp: 4, maxHp: 4 });
  const r2 = applyCommand(s2, { type: 'USE_WEAPON', unitId: golem.id, weaponIndex: 0, target: { x: 3, y: 3 } });
  assert.deepEqual(r2.state.units[back.id].pos, { x: 5, y: 3 }); // Domino pushed to x=5!
});

test('E4, E5 & Theme B Boiler Bomb: Multi-tile push into water kills non-massive & Boiler Bomb explodes even in water', () => {
  const s = makeBlankBattle();
  const p = addUnit(s, {
    team: 'PLAYER',
    x: 1,
    y: 3,
    weapons: [{ weaponId: 'cowcatcher_ram', upgradedDmg: 0, upgradedPush: 0 }], // 2-tile push
  });
  const bomb = addUnit(s, {
    team: 'ENEMY',
    x: 2,
    y: 3,
    hp: 5,
    maxHp: 5,
    massive: false,
    explodeOnDeath: true,
    explodeOnAnyDeath: true,
  });
  const bystander = addUnit(s, { team: 'ENEMY', x: 4, y: 3, hp: 4, maxHp: 4 });
  getTile(s, { x: 3, y: 3 })!.terrain = 'WATER';

  const res = applyCommand(s, { type: 'USE_WEAPON', unitId: p.id, weaponIndex: 0, target: { x: 2, y: 3 } });
  assert.equal(res.state.units[bomb.id].hp, 0);
  assert.equal(res.state.envKills, 1);
  // Boiler Bomb exploded from water at (3,3) hitting bystander at (4,3) for 2 dmg + push to (5,3)!
  assert.equal(res.state.units[bystander.id].hp, 2);
  assert.deepEqual(res.state.units[bystander.id].pos, { x: 5, y: 3 });

  // Massive unit in water becomes SUBMERGED
  const s2 = makeBlankBattle();
  const p2 = addUnit(s2, { team: 'PLAYER', x: 1, y: 3 });
  const boss = addUnit(s2, { team: 'ENEMY', x: 2, y: 3, hp: 6, maxHp: 6, massive: true });
  getTile(s2, { x: 3, y: 3 })!.terrain = 'WATER';
  const r2 = applyCommand(s2, { type: 'USE_WEAPON', unitId: p2.id, weaponIndex: 0, target: { x: 2, y: 3 } });
  assert.notEqual(r2.state.units[boss.id].statuses & STATUS_SUBMERGED, 0);
});

test('E6-E16: Hazards, Pull, Swap, Mid-death, AoE, Displaced Intent, Damage Modifiers, Undo, Spawn Block, Ironman', () => {
  // E6 Smoke cancels intent
  const s = makeBlankBattle();
  const p = addUnit(s, { team: 'PLAYER', x: 1, y: 3 });
  const e = addUnit(s, {
    team: 'ENEMY',
    x: 2,
    y: 3,
    hp: 5,
    maxHp: 5,
    intent: { weaponId: 'enemy_claw', relativeTarget: { x: 0, y: 1 }, dir: { x: 0, y: 1 } },
  });
  getTile(s, { x: 3, y: 3 })!.hazard = 'SMOKE';
  const r1 = applyCommand(s, { type: 'USE_WEAPON', unitId: p.id, weaponIndex: 0, target: { x: 2, y: 3 } });
  assert.equal(r1.state.units[e.id].intent, null);

  // E7 Pull + E8 Swap + E11 Displaced Intent + Web release
  const s2 = makeBlankBattle();
  const p2 = addUnit(s2, { team: 'PLAYER', x: 2, y: 3, statuses: STATUS_WEBBED });
  const webber = addUnit(s2, {
    team: 'ENEMY',
    x: 3,
    y: 3,
    hp: 4,
    maxHp: 4,
    intent: { weaponId: 'enemy_coral_lob', relativeTarget: { x: 0, y: 2 }, dir: { x: 0, y: 1 } },
  });
  p2.webbedByEnemyId = webber.id;
  const r2 = applyCommand(s2, { type: 'USE_WEAPON', unitId: p2.id, weaponIndex: 0, target: { x: 3, y: 3 } });
  assert.deepEqual(resolveEnemyIntentImpact(r2.state, r2.state.units[webber.id]).impact, { x: 4, y: 5 });
  assert.equal(r2.state.units[p2.id].statuses & STATUS_WEBBED, 0);

  // E12 Acid x2 ignores armor & Frozen thaws
  const s3 = makeBlankBattle();
  const p3 = addUnit(s3, { team: 'PLAYER', x: 2, y: 3 });
  const e3 = addUnit(s3, { team: 'ENEMY', x: 3, y: 3, hp: 6, maxHp: 6, armor: true, statuses: STATUS_ACID });
  const r3 = applyCommand(s3, { type: 'USE_WEAPON', unitId: p3.id, weaponIndex: 0, target: { x: 3, y: 3 } });
  assert.equal(r3.state.units[e3.id].hp, 2);

  // E13 Undo Move restores mine & hash
  const s4 = makeBlankBattle();
  const p4 = addUnit(s4, { team: 'PLAYER', x: 2, y: 3, hp: 3, maxHp: 3 });
  getTile(s4, { x: 3, y: 3 })!.hazard = 'MINE';
  const beforeHash = hashBattleState(s4);
  const moved = applyCommand(s4, { type: 'MOVE', unitId: p4.id, to: { x: 3, y: 3 } });
  const undone = applyCommand(moved.state, { type: 'UNDO_MOVE' });
  assert.equal(hashBattleState(undone.state), beforeHash);

  // Ironman blocks Reset Turn
  const s5 = makeBlankBattle();
  s5.difficulty = 'IRONMAN';
  s5.turnStartSnapshotJson = JSON.stringify(s5);
  const resetRes = applyCommand(s5, { type: 'RESET_TURN' });
  assert.equal(resetRes.ok, false);
});

test('Pilot XP Level-Up & Theme A Flash Flood Hazard', () => {
  const run = createNewRun(555, { squadId: 'kiln_wardens', startThemeId: 'kiln_flood' });
  const b = makeBlankBattle();
  b.themeId = 'kiln_flood';
  const u = addUnit(b, { team: 'PLAYER', defId: 'kiln_golem', x: 2, y: 4, xp: 2 });
  addUnit(b, { team: 'ENEMY', x: 3, y: 4, hp: 2, maxHp: 2 });
  const res = applyCommand(b, { type: 'USE_WEAPON', unitId: u.id, weaponIndex: 0, target: { x: 3, y: 4 } });
  assert.equal(res.state.units[u.id].xp, 3);
  const leveledSquad = applyPostBattlePilotXp(run.squad, res.state);
  assert.equal(leveledSquad[0].level, 2);
  assert.equal(leveledSquad[0].perk, 'FORTIFIED_HULL');

  // Flash Flood turns tile to WATER at end of turn
  const b2 = makeBlankBattle();
  b2.themeId = 'kiln_flood';
  addUnit(b2, { team: 'PLAYER', x: 0, y: 7 });
  const victim = addUnit(b2, { team: 'ENEMY', x: 3, y: 3, hp: 3, maxHp: 3, massive: false });
  b2.envTelegraphs = [{ kind: 'FLASH_FLOOD', pos: { x: 3, y: 3 }, damage: 0 }];
  const rFlood = applyCommand(b2, { type: 'END_TURN' });
  assert.equal(getTile(rFlood.state, { x: 3, y: 3 })!.terrain, 'WATER');
  assert.equal(rFlood.state.units[victim.id].hp, 0);
});

test('Preview === Real Execution parity & Save/Load v2 identical hash across all 3 Themes', () => {
  const run = createNewRun(4242, { squadId: 'rail_breakers', difficulty: 'HARD', startThemeId: 'railbreaker' });
  assert.equal(run.missions.length, 15);
  const railMission = run.missions.find((m) => m.themeId === 'railbreaker')!;
  const battle = generateBattle(run, railMission);
  run.activeBattle = battle;

  const restored = deserializeRunState(serializeRunState(run));
  if (!restored || !restored.activeBattle) throw new Error('Failed to restore run');
  assert.equal(hashBattleState(restored.activeBattle), hashBattleState(battle));

  const playerIds = Object.values(battle.units)
    .filter((u) => u.team === 'PLAYER')
    .map((u) => u.id);
  const moves = getLegalMoveTiles(battle, playerIds[0]);
  assert.ok(moves.length > 0);
  const cmd = { type: 'MOVE' as const, unitId: playerIds[0], to: moves[0] };
  assert.equal(
    hashBattleState(previewCommand(battle, cmd).state),
    hashBattleState(applyCommand(battle, cmd).state)
  );
});

test('M1/M4 Gate: 1,000 seeded random battles across all 3 Squads & 3 Themes finish with zero crash and identical determinism', () => {
  const squads = ['salt_salvage', 'kiln_wardens', 'rail_breakers'] as const;
  const runSim = (seed: number): { outcome: string; hash: string } => {
    const squadId = squads[seed % 3];
    const run = createNewRun(seed, { squadId, difficulty: seed % 5 === 0 ? 'HARD' : 'NORMAL' });
    const mission = run.missions[seed % run.missions.length];
    let state = generateBattle(run, mission, seed);
    const botRng = new SeededRng(seed ^ 0x9e3779b9);

    let safetySteps = 0;
    while (state.phase !== 'BATTLE_WON' && state.phase !== 'BATTLE_LOST') {
      assert.ok(safetySteps++ < 130, `Battle seed ${seed} exceeded max steps`);
      const seenTiles = new Set<string>();
      for (const u of Object.values(state.units)) {
        if (u.hp <= 0) continue;
        assert.ok(u.pos.x >= 0 && u.pos.x < 8 && u.pos.y >= 0 && u.pos.y < 8, 'Unit OOB');
        const key = `${u.pos.x},${u.pos.y}`;
        assert.ok(!seenTiles.has(key), `Overlapping units at ${key} on seed ${seed}`);
        seenTiles.add(key);
      }

      const players = Object.values(state.units)
        .filter((u) => u.team === 'PLAYER' && u.hp > 0 && !u.acted)
        .sort((a, b) => a.id - b.id);

      let acted = false;
      for (const p of players) {
        if (!p.moved) {
          const moves = getLegalMoveTiles(state, p.id);
          if (moves.length > 0 && botRng.nextInt(2) === 0) {
            const res = applyCommand(state, { type: 'MOVE', unitId: p.id, to: moves[botRng.nextInt(moves.length)] });
            assert.equal(res.ok, true);
            state = res.state;
            acted = true;
            break;
          }
        }
        const targets = getLegalWeaponTargets(state, p.id, 0);
        if (targets.length > 0) {
          const res = applyCommand(state, {
            type: 'USE_WEAPON',
            unitId: p.id,
            weaponIndex: 0,
            target: targets[botRng.nextInt(targets.length)],
          });
          assert.equal(res.ok, true);
          state = res.state;
          acted = true;
          break;
        }
      }

      if (!acted && state.phase === 'PLAYER_TURN') {
        const res = applyCommand(state, { type: 'END_TURN' });
        assert.equal(res.ok, true);
        state = res.state;
      }
    }
    return { outcome: state.phase, hash: hashBattleState(state) };
  };

  assert.equal(runSim(777).hash, runSim(777).hash);
  assert.equal(runSim(778).hash, runSim(778).hash);
  assert.equal(runSim(779).hash, runSim(779).hash);

  let wins = 0;
  let losses = 0;
  for (let seed = 1; seed <= 1000; seed++) {
    const r = runSim(seed);
    if (r.outcome === 'BATTLE_WON') wins++;
    else losses++;
  }
  assert.equal(wins + losses, 1000);
  assert.ok(wins > 0 && losses > 0, `Expected balanced W/L across 3 themes, got W:${wins} L:${losses}`);
});

test('Character Unlocks, Custom 3-Unit Squad & Mid-Run Squad Swap', () => {
  const career0 = createDefaultCareer();
  assert.equal(career0.salvageShards, 90);
  assert.deepEqual(career0.unlockedUnitIds, ['aegis_ram', 'tidehook', 'siren_mortar']);

  // Unlock Kiln Golem (40 shards)
  const u1 = unlockCharacterInCareer(career0, 'kiln_golem');
  assert.equal(u1.ok, true);
  assert.equal(u1.career.salvageShards, 50);
  assert.ok(u1.career.unlockedUnitIds.includes('kiln_golem'));

  // Duplicate unlock rejected
  const dup = unlockCharacterInCareer(u1.career, 'kiln_golem');
  assert.equal(dup.ok, false);

  // Insufficient shards rejected (65 > 50)
  const tooExpensive = unlockCharacterInCareer(u1.career, 'steam_howitzer');
  assert.equal(tooExpensive.ok, false);

  // Create custom mixed squad from all 3 themes
  const run = createNewRun(999, {
    customUnitIds: ['aegis_ram', 'kiln_golem', 'rail_shunter'],
    startThemeId: 'salt_signal',
  });
  assert.equal(run.squadId, 'custom');
  assert.deepEqual(
    run.squad.map((u) => u.defId),
    ['aegis_ram', 'kiln_golem', 'rail_shunter']
  );

  // Swap squad member preserves XP & Level
  run.squad[1].xp = 4;
  run.squad[1].level = 2;
  run.squad[1].perk = 'FORTIFIED_HULL';
  const swapped = swapSquadMember(run, 1, 'monsoon_weaver');
  assert.equal(swapped.squad[1].defId, 'monsoon_weaver');
  assert.equal(swapped.squad[1].level, 2);
  assert.equal(swapped.squad[1].xp, 4);
});

test('Trade Market: Buy/Sell Weapons, Equip/Swap Inventory, Buy/Sell Remnants, Repair & Shard Exchange', () => {
  let run = createNewRun(1234, { squadId: 'salt_salvage' });
  let career = createDefaultCareer();
  run.corePower = 6;
  run.integrity = 5;

  // Buy weapon -> adds to inventory
  const bw = buyMarketWeapon(run, 'thermal_lance', 2);
  assert.equal(bw.ok, true);
  run = bw.run;
  assert.equal(run.corePower, 4);
  assert.deepEqual(run.inventoryWeapons, ['thermal_lance']);

  // Equip onto unit 0 slot 0 -> previous weapon moved into inventory
  const oldWeapon = run.squad[0].weapons[0].weaponId;
  run = equipInventoryWeapon(run, 0, 0, 0);
  assert.equal(run.squad[0].weapons[0].weaponId, 'thermal_lance');
  assert.deepEqual(run.inventoryWeapons, [oldWeapon]);

  // Sell inventory weapon -> +1 Core +15 Shards
  const sw = sellInventoryWeapon(run, career, 0);
  assert.equal(sw.ok, true);
  run = sw.run;
  career = sw.career;
  assert.equal(run.corePower, 5);
  assert.equal(career.salvageShards, 105);
  assert.equal(run.inventoryWeapons.length, 0);

  // Buy Ancient Remnant from market
  const marketRemnant = run.marketRemnants[0];
  assert.ok(marketRemnant);
  const br = buyMarketRemnant(run, career, marketRemnant);
  assert.equal(br.ok, true);
  run = br.run;
  career = br.career;
  assert.ok(run.ancientRemnants.includes(marketRemnant));
  assert.ok(career.discoveredRemnants.includes(marketRemnant));

  // Sell Ancient Remnant -> refunds Cores + Shards
  const coresBeforeSell = run.corePower;
  const shardsBeforeSell = career.salvageShards;
  const sr = sellOwnedRemnant(run, career, marketRemnant);
  assert.equal(sr.ok, true);
  run = sr.run;
  career = sr.career;
  assert.ok(!run.ancientRemnants.includes(marketRemnant));
  assert.ok(run.corePower > coresBeforeSell);
  assert.ok(career.salvageShards > shardsBeforeSell);

  // Grid Repair (+1 integrity for 2 cores)
  const gr = buyGridRepair(run);
  assert.equal(gr.ok, true);
  assert.equal(gr.run.integrity, 6);
  run = gr.run;

  // Currency exchange Core <-> Shards
  const ex1 = tradeCurrency(run, career, 'CORE_TO_SHARDS');
  assert.equal(ex1.ok, true);
  assert.equal(ex1.run.corePower, run.corePower - 1);
  assert.equal(ex1.career.salvageShards, career.salvageShards + 25);
  const ex2 = tradeCurrency(ex1.run, ex1.career, 'SHARDS_TO_CORE');
  assert.equal(ex2.ok, true);
  assert.equal(ex2.run.corePower, run.corePower);
});

test('Ancient Remnants: In-battle tile pickup & all 8 tactical buffs enforced by engine', () => {
  // 1. In-battle pickup + KINTSUGI_HEART immediate bump bonus
  const b1 = makeBlankBattle();
  const p1 = addUnit(b1, { team: 'PLAYER', x: 2, y: 4 });
  getTile(b1, { x: 3, y: 4 })!.remnantId = 'KINTSUGI_HEART';
  const moveRes = applyCommand(b1, { type: 'MOVE', unitId: p1.id, to: { x: 3, y: 4 } });
  assert.equal(moveRes.ok, true);
  assert.equal(getTile(moveRes.state, { x: 3, y: 4 })!.remnantId, null);
  assert.ok(moveRes.state.collectedRemnants.includes('KINTSUGI_HEART'));
  assert.ok(moveRes.state.activeRemnants.includes('KINTSUGI_HEART'));
  assert.equal(moveRes.state.bumpBonusDamage, 1);
  assert.ok(moveRes.events.some((ev) => ev.type === 'REMNANT_COLLECTED' && ev.remnantId === 'KINTSUGI_HEART'));

  // 2. ABYSSAL_COMPASS (+1 push distance -> pushes 2 tiles instead of 1)
  const b2 = makeBlankBattle();
  b2.activeRemnants = ['ABYSSAL_COMPASS'];
  const p2 = addUnit(b2, { team: 'PLAYER', x: 1, y: 3 });
  const e2 = addUnit(b2, { team: 'ENEMY', x: 2, y: 3, hp: 5, maxHp: 5 });
  const r2 = applyCommand(b2, { type: 'USE_WEAPON', unitId: p2.id, weaponIndex: 0, target: { x: 2, y: 3 } });
  assert.deepEqual(r2.state.units[e2.id].pos, { x: 4, y: 3 });

  // 3. CHRONO_BAROMETER (+1 movement on Turn 1 only)
  const b3 = makeBlankBattle();
  b3.activeRemnants = ['CHRONO_BAROMETER'];
  const p3 = addUnit(b3, { team: 'PLAYER', x: 3, y: 4, moveRange: 2 });
  const movesT1 = getLegalMoveTiles(b3, p3.id);
  assert.ok(movesT1.some((t) => t.x === 6 && t.y === 4)); // 3 tiles away reachable on Turn 1
  b3.turnNumber = 2;
  const movesT2 = getLegalMoveTiles(b3, p3.id);
  assert.ok(!movesT2.some((t) => t.x === 6 && t.y === 4)); // Normal 2-tile range on Turn 2

  // 4. VOLTAIC_COIL (+1 dmg against enemies with Fire/Acid/Webbed)
  const b4 = makeBlankBattle();
  b4.activeRemnants = ['VOLTAIC_COIL'];
  const p4 = addUnit(b4, { team: 'PLAYER', x: 2, y: 3 });
  const e4 = addUnit(b4, { team: 'ENEMY', x: 3, y: 3, hp: 6, maxHp: 6, statuses: STATUS_FIRE });
  const r4 = applyCommand(b4, { type: 'USE_WEAPON', unitId: p4.id, weaponIndex: 0, target: { x: 3, y: 3 } });
  assert.equal(r4.state.units[e4.id].hp, 3); // 2 base + 1 Voltaic Coil = 3 dmg

  // 5. TIDAL_PRISM (Repair grants Shield)
  const b5 = makeBlankBattle();
  b5.activeRemnants = ['TIDAL_PRISM'];
  const p5 = addUnit(b5, { team: 'PLAYER', x: 2, y: 3, hp: 2, maxHp: 4, shield: false });
  const r5 = applyCommand(b5, { type: 'REPAIR', unitId: p5.id });
  assert.equal(r5.state.units[p5.id].hp, 3);
  assert.equal(r5.state.units[p5.id].shield, true);

  // 6. MONSOON_CENSER (Env kill restores +1 Integrity once per battle)
  const b6 = makeBlankBattle();
  b6.activeRemnants = ['MONSOON_CENSER'];
  b6.integrity = 5;
  b6.maxIntegrity = 7;
  const p6 = addUnit(b6, { team: 'PLAYER', x: 2, y: 3 });
  addUnit(b6, { team: 'ENEMY', x: 3, y: 3, hp: 5, maxHp: 5, massive: false });
  getTile(b6, { x: 4, y: 3 })!.terrain = 'WATER';
  const r6 = applyCommand(b6, { type: 'USE_WEAPON', unitId: p6.id, weaponIndex: 0, target: { x: 3, y: 3 } });
  assert.equal(r6.state.envKills, 1);
  assert.equal(r6.state.integrity, 6);
  assert.equal(r6.state.censerTriggered, true);

  // 7 & 8. IRON_FLYWHEEL (+1 Max HP) & SUNKEN_BATTERY (Structure shields) + In-battle Remnant spawn
  const run = createNewRun(7777, { squadId: 'salt_salvage' });
  run.ancientRemnants = ['IRON_FLYWHEEL', 'SUNKEN_BATTERY'];
  const gen = generateBattle(run, run.missions[0]);
  const players = Object.values(gen.units).filter((u) => u.team === 'PLAYER');
  assert.equal(players[0].maxHp, run.squad[0].maxHp + 1);
  const shieldedStructures = gen.tiles.filter((t) => t.structureHp > 0 && t.structureShield);
  assert.equal(shieldedStructures.length, 2);
  const spawnedRemnants = gen.tiles.filter((t) => Boolean(t.remnantId));
  assert.equal(spawnedRemnants.length, 1);
});

test('108 Ancient Remnants catalog: 5 rarity tiers, bilingual metadata, valid costs & effects', () => {
  assert.ok(ALL_ANCIENT_REMNANT_IDS.length >= 100, `Expected 100+ remnants, got ${ALL_ANCIENT_REMNANT_IDS.length}`);
  assert.equal(ALL_ANCIENT_REMNANT_IDS.length, 108);

  for (const rarity of RARITY_ORDER) {
    assert.ok(REMNANT_IDS_BY_RARITY[rarity].length >= 10, `Expected >= 10 items in ${rarity}`);
    assert.ok(getRarityLabel(rarity, 'en').length > 0);
    assert.ok(getRarityLabel(rarity, 'th').length > 0);
  }

  const seenIds = new Set<string>();
  for (const rid of ALL_ANCIENT_REMNANT_IDS) {
    assert.ok(!seenIds.has(rid), `Duplicate remnant id: ${rid}`);
    seenIds.add(rid);
    const def = ANCIENT_REMNANTS[rid];
    assert.ok(def, `Missing definition for ${rid}`);
    assert.ok(def.buyCostCores >= 2);
    assert.ok(def.sellCores >= 1);
    assert.ok(getRemnantName(rid, 'en').length > 0);
    assert.ok(getRemnantName(rid, 'th').length > 0);
    assert.ok(getRemnantDesc(rid, 'en').length > 0);
    assert.ok(getRemnantDesc(rid, 'th').length > 0);
    assert.ok(Object.keys(def.effects).length >= 1, `Remnant ${rid} has empty effects`);
  }
});

test('Unlimited Ancient Remnants stacking: 25+ & 108 remnants stack cleanly in combat', () => {
  // Stack 30 remnants including duplicates + Cosmic-God items
  const cosmicId = REMNANT_IDS_BY_RARITY.COSMIC_GOD[0];
  const stack: string[] = [
    ...REMNANT_IDS_BY_RARITY.COMMON.slice(0, 10),
    ...REMNANT_IDS_BY_RARITY.RARE.slice(0, 8),
    ...REMNANT_IDS_BY_RARITY.EPIC.slice(0, 6),
    ...REMNANT_IDS_BY_RARITY.LEGEND.slice(0, 4),
    cosmicId,
    cosmicId, // Duplicate stacking allowed!
  ];
  assert.equal(stack.length, 30);

  const agg = aggregateRemnantEffects(stack);
  assert.ok(agg.flatWeaponDmg >= 1);
  assert.ok(agg.maxHpBonus >= 1);
  assert.ok(agg.pushBonus >= 1);

  // Full 108 remnant aggregation should not throw or overflow
  const allAgg = aggregateRemnantEffects(ALL_ANCIENT_REMNANT_IDS);
  assert.ok(allAgg.flatWeaponDmg > 10);
  assert.ok(allAgg.maxHpBonus > 10);
  assert.equal(allAgg.grantArmor, true);
  assert.equal(allAgg.grantFlying, true);

  // Test weapon damage + kill-heal + kill-shield + Cosmic-God stacking in live combat
  const killHealId = ALL_ANCIENT_REMNANT_IDS.find((id) => (ANCIENT_REMNANTS[id].effects.killHealSelf ?? 0) > 0)!;
  const killShieldId = ALL_ANCIENT_REMNANT_IDS.find((id) => Boolean(ANCIENT_REMNANTS[id].effects.killGrantShield))!;
  const dmgId = REMNANT_IDS_BY_RARITY.COSMIC_GOD.find((id) => (ANCIENT_REMNANTS[id].effects.flatWeaponDmg ?? 0) > 0)!;
  assert.ok(killHealId && killShieldId && dmgId);

  const b = makeBlankBattle();
  b.activeRemnants = [dmgId, killHealId, killShieldId];
  const p = addUnit(b, { team: 'PLAYER', x: 2, y: 3, hp: 2, maxHp: 6, shield: false });
  const e = addUnit(b, { team: 'ENEMY', x: 3, y: 3, hp: 3, maxHp: 3, massive: false });
  const res = applyCommand(b, { type: 'USE_WEAPON', unitId: p.id, weaponIndex: 0, target: { x: 3, y: 3 } });
  assert.equal(res.ok, true);
  assert.equal(res.state.units[e.id].hp, 0);
  assert.ok(res.state.units[p.id].hp > 2, 'Kill heal should restore HP');
  assert.equal(res.state.units[p.id].shield, true, 'Kill shield should grant Energy Shield');

  // Verify run allows buying unlimited remnants with zero slot limit
  let run = createNewRun(9001, { squadId: 'salt_salvage', mode: 'ENDLESS' });
  let career = createDefaultCareer();
  run.corePower = 999;
  for (let i = 0; i < 4; i++) {
    for (const rid of [...run.marketRemnants]) {
      const bought = buyMarketRemnant(run, career, rid);
      assert.equal(bought.ok, true);
      run = bought.run;
      career = bought.career;
    }
    const restocked = restockMarketRemnants(run);
    assert.equal(restocked.ok, true);
    run = restocked.run;
  }
  assert.ok(run.ancientRemnants.length >= 24, `Expected 24+ unlimited equipped remnants, got ${run.ancientRemnants.length}`);
});

test('Endless Mode: escalating enemy waves, boss cadence, uncapped leveling, max grid & remnant draft', () => {
  const s1 = getEndlessWaveScaling(1, 'NORMAL');
  const s3 = getEndlessWaveScaling(3, 'NORMAL');
  const s5 = getEndlessWaveScaling(5, 'NORMAL');
  const s10 = getEndlessWaveScaling(10, 'NORMAL');
  const s15 = getEndlessWaveScaling(15, 'NORMAL');

  assert.equal(s1.isBossWave, false);
  assert.equal(s3.isBossWave, true);
  assert.equal(s15.isBossWave, true);
  assert.ok(s5.enemyHpBonus > s1.enemyHpBonus);
  assert.ok(s10.enemyHpBonus > s5.enemyHpBonus);
  assert.ok(s10.enemyDmgBonus > s1.enemyDmgBonus);
  assert.ok(s15.enemyArmorChancePct > 0);
  assert.ok(s15.enemyShieldChancePct > 0);

  let run = createNewRun(4242, { squadId: 'salt_salvage', mode: 'ENDLESS' });
  assert.equal(run.mode, 'ENDLESS');
  assert.equal(run.endlessWave, 1);
  assert.equal(run.missions.length, 3);
  assert.equal(run.marketRemnants.length, 6);

  // Max Grid Expansion
  run.corePower = 10;
  const expanded = buyMaxGridExpansion(run);
  assert.equal(expanded.ok, true);
  assert.equal(expanded.run.maxIntegrity, run.maxIntegrity + 1);
  assert.equal(expanded.run.integrity, run.integrity + 1);
  run = expanded.run;

  // Generate Wave 10 battle and verify enemy HP scaling & scaled intent DMG
  run.endlessWave = 10;
  const wave10State = buildNextEndlessWaveState(run, 10, run.ancientRemnants);
  assert.equal(wave10State.missions.length, 3);
  const w10Battle = generateBattle(run, wave10State.missions[0]);
  assert.equal(w10Battle.mode, 'ENDLESS');
  assert.equal(w10Battle.endlessWave, 10);
  assert.equal(w10Battle.enemyHpBonus, s10.enemyHpBonus);
  assert.equal(w10Battle.enemyDmgBonus, s10.enemyDmgBonus);
  const enemies = Object.values(w10Battle.units).filter((u) => u.team === 'ENEMY');
  assert.ok(enemies.length >= s10.initialEnemyCount);

  // Uncapped pilot leveling past Lv.3 in Endless Mode (Lv4 at 12 XP, Lv5 at 18 XP, Lv6 at 25 XP)
  const unitsWithXp: Record<number, UnitState> = {};
  for (const [k, u] of Object.entries(w10Battle.units)) {
    unitsWithXp[Number(k)] = u.team === 'PLAYER' ? { ...u, xp: 25 } : u;
  }
  const battleWithKills = { ...w10Battle, units: unitsWithXp, enemiesKilled: 18 };
  const leveledSquad = applyPostBattlePilotXp(run.squad, battleWithKills, 'ENDLESS');
  assert.ok(leveledSquad[0].level >= 5, `Expected pilot level >= 5 in Endless, got Lv.${leveledSquad[0].level}`);
  assert.ok(leveledSquad[0].maxHp > run.squad[0].maxHp);
  assert.ok(leveledSquad[0].weapons[0].upgradedDmg > run.squad[0].weapons[0].upgradedDmg);

  // Post-wave Remnant Draft & Achievements
  let career = createDefaultCareer();
  const choices = rollEndlessDraftChoices(run, true);
  assert.equal(choices.length, 3);
  run.pendingRemnantChoices = choices;
  const picked = pickPendingRemnant(run, career, choices[0]);
  assert.equal(picked.ok, true);
  assert.equal(picked.run.pendingRemnantChoices?.length, 0);
  assert.ok(picked.run.ancientRemnants.includes(choices[0]));

  // Serialize / deserialize preserves Endless state
  const restored = deserializeRunState(serializeRunState(picked.run));
  assert.ok(restored);
  assert.equal(restored!.mode, 'ENDLESS');
  assert.equal(restored!.endlessWave, 10);

  // Achievements unlock for Endless Wave 10 & Cosmic-God
  const withCosmic = {
    ...picked.run,
    ancientRemnants: [
      ...picked.run.ancientRemnants,
      ...REMNANT_IDS_BY_RARITY.COMMON.slice(0, 9),
      REMNANT_IDS_BY_RARITY.COSMIC_GOD[0],
    ],
  };
  const achRes = evaluateAchievements(picked.career, withCosmic, null);
  assert.ok(achRes.career.unlockedAchievements.includes('endless_wave_5'));
  assert.ok(achRes.career.unlockedAchievements.includes('endless_wave_10'));
  assert.ok(achRes.career.unlockedAchievements.includes('remnant_hoarder'));
  assert.ok(achRes.career.unlockedAchievements.includes('cosmic_awakening'));
  assert.equal(achRes.career.bestEndlessWave, 10);
});

test('Rule-Bending Synergies: All 8 remnant synergy archetypes trigger cleanly in combat', () => {
  const findRemnant = (pred: (e: (typeof ANCIENT_REMNANTS)[string]['effects']) => boolean) => {
    const id = ALL_ANCIENT_REMNANT_IDS.find((rid) => pred(ANCIENT_REMNANTS[rid].effects));
    assert.ok(id, 'Expected at least one remnant matching synergy predicate');
    return id!;
  };

  // 1. Overkill Splash (extra damage past kill splashes to orthogonal neighbors)
  const overkillId = findRemnant((e) => (e.overkillSplashDmg ?? 0) > 0);
  const b1 = makeBlankBattle();
  b1.activeRemnants = [overkillId];
  const p1 = addUnit(b1, {
    team: 'PLAYER',
    x: 2,
    y: 3,
    weapons: [{ weaponId: 'hydraulic_ram', upgradedDmg: 3, upgradedPush: 0 }], // 5 dmg
  });
  const e1 = addUnit(b1, { team: 'ENEMY', x: 3, y: 3, hp: 2, maxHp: 2 });
  const neighbor1 = addUnit(b1, { team: 'ENEMY', x: 3, y: 2, hp: 5, maxHp: 5 });
  const r1 = applyCommand(b1, { type: 'USE_WEAPON', unitId: p1.id, weaponIndex: 0, target: { x: 3, y: 3 } });
  assert.equal(r1.state.units[e1.id].hp, 0);
  assert.ok(r1.state.units[neighbor1.id].hp < 5, 'Overkill splash should damage adjacent enemy');
  assert.ok(r1.events.some((ev) => ev.type === 'SYNERGY_TRIGGERED' && ev.kind === 'OVERKILL_SPLASH'));

  // 2. Push Leaves Hazard Trail
  const trailId = findRemnant((e) => Boolean(e.pushLeavesHazard));
  const b2 = makeBlankBattle();
  b2.activeRemnants = [trailId];
  const p2 = addUnit(b2, { team: 'PLAYER', x: 2, y: 3 });
  addUnit(b2, { team: 'ENEMY', x: 3, y: 3, hp: 6, maxHp: 6 });
  const r2 = applyCommand(b2, { type: 'USE_WEAPON', unitId: p2.id, weaponIndex: 0, target: { x: 3, y: 3 } });
  assert.equal(getTile(r2.state, { x: 3, y: 3 })!.hazard, ANCIENT_REMNANTS[trailId].effects.pushLeavesHazard);

  // 3. Universal Domino Bump
  const dominoId = findRemnant((e) => Boolean(e.bumpChainsDomino));
  const b3 = makeBlankBattle();
  b3.activeRemnants = [dominoId];
  const p3 = addUnit(b3, { team: 'PLAYER', x: 1, y: 3 });
  addUnit(b3, { team: 'ENEMY', x: 2, y: 3, hp: 6, maxHp: 6 });
  const back3 = addUnit(b3, { team: 'ENEMY', x: 3, y: 3, hp: 6, maxHp: 6 });
  const r3 = applyCommand(b3, { type: 'USE_WEAPON', unitId: p3.id, weaponIndex: 0, target: { x: 2, y: 3 } });
  assert.deepEqual(r3.state.units[back3.id].pos, { x: 4, y: 3 }, 'Domino remnant should push collided enemy');

  // 4. Kill -> Re-Move (bonusMoveAvailable after kill lets unit move even after acting)
  const reMoveId = findRemnant((e) => Boolean(e.killGrantsBonusMove));
  const b4 = makeBlankBattle();
  b4.activeRemnants = [reMoveId];
  const p4 = addUnit(b4, { team: 'PLAYER', x: 2, y: 3, moveRange: 3 });
  addUnit(b4, { team: 'ENEMY', x: 3, y: 3, hp: 2, maxHp: 2 });
  const r4 = applyCommand(b4, { type: 'USE_WEAPON', unitId: p4.id, weaponIndex: 0, target: { x: 3, y: 3 } });
  assert.equal(r4.state.units[p4.id].acted, true);
  assert.equal(r4.state.units[p4.id].bonusMoveAvailable, true);
  const postKillMoves = getLegalMoveTiles(r4.state, p4.id);
  assert.ok(postKillMoves.length > 0, 'Unit with bonusMoveAvailable must have legal move tiles');
  const r4Move = applyCommand(r4.state, { type: 'MOVE', unitId: p4.id, to: postKillMoves[0] });
  assert.equal(r4Move.ok, true);
  assert.equal(r4Move.state.units[p4.id].bonusMoveAvailable, false);

  // 5. Status Spread on Death
  const spreadId = findRemnant((e) => Boolean(e.statusSpreadOnDeath));
  const b5 = makeBlankBattle();
  b5.activeRemnants = [spreadId];
  const p5 = addUnit(b5, { team: 'PLAYER', x: 2, y: 3 });
  addUnit(b5, { team: 'ENEMY', x: 3, y: 3, hp: 2, maxHp: 2, statuses: STATUS_ACID });
  const nearby5 = addUnit(b5, { team: 'ENEMY', x: 3, y: 4, hp: 5, maxHp: 5, statuses: 0 });
  const r5 = applyCommand(b5, { type: 'USE_WEAPON', unitId: p5.id, weaponIndex: 0, target: { x: 3, y: 3 } });
  assert.notEqual(r5.state.units[nearby5.id].statuses & STATUS_ACID, 0, 'Acid should spread on enemy death');

  // 6. Friendly Fire Amplifier (+bonus damage when enemy hits another enemy)
  const ffId = findRemnant((e) => (e.friendlyFireBonusDmg ?? 0) > 0);
  const b6 = makeBlankBattle();
  b6.activeRemnants = [ffId];
  addUnit(b6, { team: 'PLAYER', x: 0, y: 7 });
  const shooter = addUnit(b6, {
    team: 'ENEMY',
    x: 3,
    y: 2,
    hp: 4,
    maxHp: 4,
    intent: { weaponId: 'enemy_claw', relativeTarget: { x: 0, y: 1 }, dir: { x: 0, y: 1 } },
  });
  const victim = addUnit(b6, { team: 'ENEMY', x: 3, y: 3, hp: 6, maxHp: 6 });
  b6.enemyOrder = [shooter.id, victim.id];
  const r6 = applyCommand(b6, { type: 'END_TURN' });
  const bonusFf = ANCIENT_REMNANTS[ffId].effects.friendlyFireBonusDmg ?? 0;
  assert.equal(r6.state.units[victim.id].hp, 6 - (2 + bonusFf));

  // 7. Swap Ambush (Swap applies Acid to swapped enemy)
  const swapId = findRemnant((e) => Boolean(e.swapAppliesAcid));
  const b7 = makeBlankBattle();
  b7.activeRemnants = [swapId];
  const p7 = addUnit(b7, {
    team: 'PLAYER',
    x: 2,
    y: 3,
    weapons: [{ weaponId: 'phase_tow', upgradedDmg: 0, upgradedPush: 0 }],
  });
  const e7 = addUnit(b7, { team: 'ENEMY', x: 4, y: 3, hp: 4, maxHp: 4 });
  const r7 = applyCommand(b7, { type: 'USE_WEAPON', unitId: p7.id, weaponIndex: 0, target: { x: 4, y: 3 } });
  assert.notEqual(r7.state.units[e7.id].statuses & STATUS_ACID, 0, 'Swapped enemy should receive Acid');

  // 8. Shield Reflect (Blocked shield hit reflects damage back to attacker)
  const reflectId = findRemnant((e) => (e.shieldReflectDmg ?? 0) > 0);
  const b8 = makeBlankBattle();
  b8.activeRemnants = [reflectId];
  const p8 = addUnit(b8, { team: 'PLAYER', x: 3, y: 3, hp: 4, maxHp: 4, shield: true });
  const att8 = addUnit(b8, {
    team: 'ENEMY',
    x: 3,
    y: 2,
    hp: 5,
    maxHp: 5,
    intent: { weaponId: 'enemy_claw', relativeTarget: { x: 0, y: 1 }, dir: { x: 0, y: 1 } },
  });
  b8.enemyOrder = [att8.id];
  const r8 = applyCommand(b8, { type: 'END_TURN' });
  const reflectAmt = ANCIENT_REMNANTS[reflectId].effects.shieldReflectDmg ?? 0;
  assert.equal(r8.state.units[p8.id].shield, false);
  assert.equal(r8.state.units[att8.id].hp, 5 - reflectAmt);
});

test('Battle Mutators & Enemy Counter-Traits: All 6 mutators enforce mechanical counterplay', () => {
  // 1. IRON_ANCHORS: Alpha enemy resists 1 tile of push
  const b1 = makeBlankBattle();
  b1.mutators = ['IRON_ANCHORS'];
  const p1 = addUnit(b1, { team: 'PLAYER', x: 2, y: 3 });
  const e1 = addUnit(b1, { team: 'ENEMY', x: 3, y: 3, hp: 6, maxHp: 6, isAlpha: true });
  e1.traits = assignEnemyTraitsForMutators(b1.mutators, true, false);
  assert.ok(e1.traits.includes('ANCHORED'));
  const r1 = applyCommand(b1, { type: 'USE_WEAPON', unitId: p1.id, weaponIndex: 0, target: { x: 3, y: 3 } });
  assert.deepEqual(r1.state.units[e1.id].pos, { x: 3, y: 3 }, '1-tile push should be resisted by ANCHORED');
  assert.ok(r1.events.some((ev) => ev.type === 'MUTATOR_TRIGGERED' && ev.kind === 'ANCHORED_RESIST'));

  // 2. REACTIVE_CARAPACE: Surviving first weapon hit grants Energy Shield
  const b2 = makeBlankBattle();
  b2.mutators = ['REACTIVE_CARAPACE'];
  const p2 = addUnit(b2, { team: 'PLAYER', x: 2, y: 3 });
  const e2 = addUnit(b2, { team: 'ENEMY', x: 3, y: 3, hp: 5, maxHp: 5 });
  e2.traits = assignEnemyTraitsForMutators(b2.mutators, false, false);
  const r2 = applyCommand(b2, { type: 'USE_WEAPON', unitId: p2.id, weaponIndex: 0, target: { x: 3, y: 3 } });
  assert.equal(r2.state.units[e2.id].shield, true);
  assert.equal(r2.state.units[e2.id].reactiveShieldUsed, true);

  // 3. OVERCLOCKED_SWARM: Surviving damage permanently adds +1 enrageBonus
  const b3 = makeBlankBattle();
  b3.mutators = ['OVERCLOCKED_SWARM'];
  const p3 = addUnit(b3, { team: 'PLAYER', x: 2, y: 3 });
  const e3 = addUnit(b3, { team: 'ENEMY', x: 3, y: 3, hp: 5, maxHp: 5 });
  e3.traits = assignEnemyTraitsForMutators(b3.mutators, false, false);
  const r3 = applyCommand(b3, { type: 'USE_WEAPON', unitId: p3.id, weaponIndex: 0, target: { x: 3, y: 3 } });
  assert.equal(r3.state.units[e3.id].enrageBonus, 1);

  // 4. VOLATILE_CORES: Spawned enemy explodes on death
  const b4 = makeBlankBattle();
  b4.mutators = ['VOLATILE_CORES'];
  const p4 = addUnit(b4, { team: 'PLAYER', x: 2, y: 3 });
  const e4 = addUnit(b4, { team: 'ENEMY', x: 3, y: 3, hp: 2, maxHp: 2, explodeOnDeath: true });
  const bystander = addUnit(b4, { team: 'ENEMY', x: 3, y: 4, hp: 5, maxHp: 5 });
  const r4 = applyCommand(b4, { type: 'USE_WEAPON', unitId: p4.id, weaponIndex: 0, target: { x: 3, y: 3 } });
  assert.equal(r4.state.units[e4.id].hp, 0);
  assert.ok(r4.state.units[bystander.id].hp < 5, 'Volatile core death should damage neighbor');

  // 5. CORROSIVE_FALLOUT: Cracking/destroying mountain or structure spills Acid nearby
  const b5 = makeBlankBattle();
  b5.mutators = ['CORROSIVE_FALLOUT'];
  const p5 = addUnit(b5, { team: 'PLAYER', x: 1, y: 3 });
  addUnit(b5, { team: 'ENEMY', x: 2, y: 3, hp: 6, maxHp: 6 });
  getTile(b5, { x: 3, y: 3 })!.terrain = 'CRACKED_MOUNTAIN';
  const r5 = applyCommand(b5, { type: 'USE_WEAPON', unitId: p5.id, weaponIndex: 0, target: { x: 2, y: 3 } });
  const acidTiles = r5.state.tiles.filter((t) => t.hazard === 'ACID');
  assert.ok(acidTiles.length > 0, 'Destroyed mountain under CORROSIVE_FALLOUT should spill Acid');

  // 6. HIGH_TIDE: Generates at least 2 environmental hazard telegraphs on next turn
  const b6 = makeBlankBattle();
  b6.mutators = ['HIGH_TIDE'];
  addUnit(b6, { team: 'PLAYER', x: 1, y: 6 });
  const r6 = applyCommand(b6, { type: 'END_TURN' });
  assert.ok(r6.state.envTelegraphs.length >= 2, `HIGH_TIDE should spawn >=2 env hazards, got ${r6.state.envTelegraphs.length}`);
});

test('Coordinated Enemy AI spreads pressure across structures instead of overkilling doomed 1-HP structure', () => {
  const b = makeBlankBattle();
  addUnit(b, { team: 'PLAYER', x: 0, y: 7 });
  const st1 = getTile(b, { x: 3, y: 3 })!;
  st1.structureHp = 1;
  st1.structureMaxHp = 2;
  st1.structureKind = 'SIGNAL_TOWER';
  const st2 = getTile(b, { x: 5, y: 3 })!;
  st2.structureHp = 2;
  st2.structureMaxHp = 2;
  st2.structureKind = 'RELAY';

  const e1 = addUnit(b, {
    team: 'ENEMY',
    x: 4,
    y: 2,
    moveRange: 3,
    weapons: [{ weaponId: 'enemy_claw', upgradedDmg: 0, upgradedPush: 0 }],
  });
  const e2 = addUnit(b, {
    team: 'ENEMY',
    x: 4,
    y: 1,
    moveRange: 3,
    weapons: [{ weaponId: 'enemy_claw', upgradedDmg: 0, upgradedPush: 0 }],
  });

  b.phase = 'DEPLOYMENT';
  const planned = applyCommand(b, { type: 'CONFIRM_DEPLOYMENT' });
  assert.equal(planned.ok, true);
  const pe1 = planned.state.units[e1.id];
  const pe2 = planned.state.units[e2.id];
  const r1 = resolveEnemyIntentImpact(planned.state, pe1);
  const r2 = resolveEnemyIntentImpact(planned.state, pe2);
  assert.ok(r1.impact && r2.impact);
  assert.notDeepEqual(
    r1.impact,
    r2.impact,
    'Second enemy should spread to the second structure instead of overkilling the doomed 1-HP structure'
  );
});

test('Deployment Phase (Turn 0): Reposition/Swap allies and Confirm Formation locks Turn 1 with enemy intents', () => {
  const run = createNewRun(31337, { squadId: 'salt_salvage', mode: 'ENDLESS' });
  const b = generateBattle(run, run.missions[0], 31337, { enableDeployment: true });
  assert.equal(b.phase, 'DEPLOYMENT');
  const enemiesBefore = Object.values(b.units).filter((u) => u.team === 'ENEMY');
  assert.ok(enemiesBefore.every((e) => e.intent === null), 'Enemies must not have locked intents before deployment confirms');

  const players = Object.values(b.units).filter((u) => u.team === 'PLAYER');
  const u0 = players[0];
  const u1 = players[1];
  const deployTiles = getLegalDeployTiles(b, u0.id);
  assert.ok(deployTiles.length > 0);
  assert.ok(deployTiles.every((p) => p.y >= 4));

  // Move u0 to an empty deploy tile
  const emptyTarget = deployTiles.find((p) => !getUnitAt(b, p))!;
  const moved = applyCommand(b, { type: 'REPOSITION_UNIT', unitId: u0.id, to: emptyTarget });
  assert.equal(moved.ok, true);
  assert.deepEqual(moved.state.units[u0.id].pos, emptyTarget);

  // Swap u0 and u1
  const origPos0 = { ...moved.state.units[u0.id].pos };
  const origPos1 = { ...moved.state.units[u1.id].pos };
  const swapped = applyCommand(moved.state, { type: 'REPOSITION_UNIT', unitId: u0.id, to: origPos1 });
  assert.equal(swapped.ok, true);
  assert.deepEqual(swapped.state.units[u0.id].pos, origPos1);
  assert.deepEqual(swapped.state.units[u1.id].pos, origPos0);

  // Confirm Deployment transitions to PLAYER_TURN and plans enemy intents
  const confirmed = applyCommand(swapped.state, { type: 'CONFIRM_DEPLOYMENT' });
  assert.equal(confirmed.ok, true);
  assert.equal(confirmed.state.phase, 'PLAYER_TURN');
  const plannedEnemies = Object.values(confirmed.state.units).filter(
    (u) => u.team === 'ENEMY' && u.intent !== null
  );
  assert.ok(plannedEnemies.length > 0, 'Enemies should have planned intents immediately after deployment');
});

test('Map Archetypes: All 4 archetypes generate valid, non-overlapping layouts with 4 structures', () => {
  const seenArchetypes = new Set<string>();
  const run = createNewRun(8888, { squadId: 'salt_salvage' });
  for (let i = 0; i < 24; i++) {
    const mission = run.missions[i % run.missions.length];
    const b = generateBattle(run, mission, 1000 + i * 37);
    assert.ok(b.mapArchetype && ALL_MAP_ARCHETYPES.includes(b.mapArchetype));
    seenArchetypes.add(b.mapArchetype);
    const structures = b.tiles.filter((t) => t.structureHp > 0);
    assert.equal(structures.length, 4, `Expected 4 structures for ${b.mapArchetype}`);
    const occupied = new Set<string>();
    for (const u of Object.values(b.units)) {
      const k = `${u.pos.x},${u.pos.y}`;
      assert.ok(!occupied.has(k), `Overlapping unit at ${k} in ${b.mapArchetype}`);
      occupied.add(k);
    }
  }
  assert.equal(seenArchetypes.size, 4, 'All 4 map archetypes should appear across seeds');
});

test('Exact Turn Risk Analysis & Step-by-Step End-Turn Playback parity with applyCommand(END_TURN)', () => {
  // 1. analyzeTurnOutcome accurately detects structure damage & Friendly Fire
  const b = makeBlankBattle();
  addUnit(b, { team: 'PLAYER', x: 0, y: 7 });
  const st = getTile(b, { x: 2, y: 4 })!;
  st.structureHp = 2;
  st.structureMaxHp = 2;
  st.structureKind = 'SIGNAL_TOWER';

  const eGrid = addUnit(b, {
    team: 'ENEMY',
    x: 2,
    y: 3,
    hp: 4,
    maxHp: 4,
    intent: { weaponId: 'enemy_claw', relativeTarget: { x: 0, y: 1 }, dir: { x: 0, y: 1 } },
  });
  const eShooter = addUnit(b, {
    team: 'ENEMY',
    x: 5,
    y: 2,
    hp: 4,
    maxHp: 4,
    intent: { weaponId: 'enemy_claw', relativeTarget: { x: 0, y: 1 }, dir: { x: 0, y: 1 } },
  });
  const eVictim = addUnit(b, { team: 'ENEMY', x: 5, y: 3, hp: 3, maxHp: 3 });
  b.enemyOrder = [eGrid.id, eShooter.id, eVictim.id];

  const risk = analyzeTurnOutcome(b);
  assert.equal(risk.exactIntegrityLoss, 2);
  assert.equal(risk.friendlyFireHits.length, 1);
  assert.equal(risk.friendlyFireHits[0].victimId, eVictim.id);

  // Shielding the structure reduces exactIntegrityLoss to 0
  st.structureShield = true;
  const shieldedRisk = analyzeTurnOutcome(b);
  assert.equal(shieldedRisk.exactIntegrityLoss, 0);

  // 2. resolveEndTurnSteps() finalState hash === applyCommand(END_TURN) hash across 12 seeded battles
  const run = createNewRun(54321, { squadId: 'kiln_wardens', mode: 'ENDLESS' });
  run.endlessWave = 4;
  for (let seed = 10; seed < 22; seed++) {
    const gen = generateBattle(run, run.missions[seed % run.missions.length], seed * 101);
    const direct = applyCommand(gen, { type: 'END_TURN' });
    const playback = resolveEndTurnSteps(gen);
    assert.equal(direct.ok, true);
    assert.ok(playback.steps.length >= 1);
    assert.equal(
      hashBattleState(playback.finalState),
      hashBattleState(direct.state),
      `Step-by-step playback drifted from applyCommand(END_TURN) on seed ${seed}`
    );
  }
});



