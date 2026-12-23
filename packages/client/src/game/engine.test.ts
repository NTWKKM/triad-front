import test from 'node:test';
import assert from 'node:assert/strict';
import {
  castHeroSkill,
  checkPostActionOutcome,
  claimRewardAndAdvance,
  classifyEnemyIntent,
  computeSynergies,
  createNewRun,
  executeSingleEnemyIntent,
  getReachableTiles,
  moveHero,
  planEnemyIntents,
  previewSkill,
  resetCurrentTurn,
  startNextPlayerTurn,
  undoLastStep,
} from './engine';

test('computeSynergies detects Triad Harmony and Order thresholds', () => {
  const balanced = computeSynergies(['vanguard', 'warden', 'sapper']);
  assert.equal(balanced.triadHarmony, true);
  assert.equal(balanced.aegisDawn, false);
  assert.equal(balanced.livingSoil, false);
  assert.equal(balanced.overclock, false);

  const twinSun = computeSynergies(['vanguard', 'sunblade', 'sapper']);
  assert.equal(twinSun.triadHarmony, false);
  assert.equal(twinSun.aegisDawn, true);
  assert.equal(twinSun.sunwardCount, 2);

  const twinVerdant = computeSynergies(['warden', 'archer', 'mortar']);
  assert.equal(twinVerdant.livingSoil, true);

  const twinClock = computeSynergies(['sapper', 'mortar', 'vanguard']);
  assert.equal(twinClock.overclock, true);
});

test('moveHero respects reachable tiles and updates undo stack', () => {
  const state = createNewRun(['vanguard', 'warden', 'sapper']);
  const hero = state.units.find((u) => u.team === 'player')!;
  const origPos = { x: hero.x, y: hero.y };
  const reach = getReachableTiles(state, hero);
  assert.ok(reach.length > 0);
  const dest = reach[0];
  const ev = moveHero(state, hero.id, dest);
  assert.ok(ev.length >= 1);
  assert.equal(hero.x, dest.x);
  assert.equal(hero.y, dest.y);
  assert.equal(hero.moved, true);

  const undone = undoLastStep(state);
  const restoredHero = undone.units.find((u) => u.id === hero.id)!;
  assert.equal(restoredHero.x, origPos.x);
  assert.equal(restoredHero.y, origPos.y);
  assert.equal(restoredHero.moved, false);
});

test('Shield Bash pushes enemy into chasm for instant DROP KO and Triad Harmony shield', () => {
  const state = createNewRun(['vanguard', 'warden', 'sapper']);
  const vanguard = state.units.find((u) => u.heroClass === 'vanguard')!;
  const enemy = state.units.find((u) => u.team === 'enemy')!;
  // Clear tile (0,0) chasm edge setup: Vanguard at (1,0), enemy at (0,1)? Wait (0,0) is chasm
  state.grid[0][0].terrain = 'chasm';
  state.grid[0][1].terrain = 'stone';
  state.grid[0][2].terrain = 'stone';
  vanguard.x = 2;
  vanguard.y = 0;
  vanguard.shield = 0;
  enemy.x = 1;
  enemy.y = 0;
  enemy.hp = 5;
  enemy.maxHp = 5;

  const preview = previewSkill(state, vanguard.id, 0, { x: 1, y: 0 });
  assert.equal(preview.valid, true);
  assert.ok(preview.callouts.some((c) => c.tone === 'fall'));

  const ev = castHeroSkill(state, vanguard.id, 0, { x: 1, y: 0 });
  assert.ok(ev.some((e) => e.type === 'fall_ko'));
  assert.equal(enemy.hp, 0);
  assert.equal(state.stats.abyssDrops, 1);
  assert.equal(vanguard.shield, 1); // Triad Harmony proc!
});

test('Collision Slam deals bonus damage to both pushed unit and blocker', () => {
  const state = createNewRun(['vanguard', 'warden', 'sapper']);
  const vanguard = state.units.find((u) => u.heroClass === 'vanguard')!;
  const enemies = state.units.filter((u) => u.team === 'enemy');
  const e1 = enemies[0];
  const e2 = enemies[1];
  state.grid[2][2].terrain = 'stone';
  state.grid[2][3].terrain = 'stone';
  state.grid[2][4].terrain = 'stone';
  vanguard.x = 2;
  vanguard.y = 2;
  e1.x = 3;
  e1.y = 2;
  e1.hp = 4;
  e2.x = 4;
  e2.y = 2;
  e2.hp = 4;

  const ev = castHeroSkill(state, vanguard.id, 0, { x: 3, y: 2 });
  assert.ok(ev.some((e) => e.type === 'slam'));
  assert.equal(e1.hp, 1); // 2 bash + 1 slam
  assert.equal(e2.hp, 3); // 1 slam
  assert.equal(state.stats.slams, 1);
});

test('Volt Coil conducts Shock damage through connected Water tiles', () => {
  const state = createNewRun(['vanguard', 'warden', 'sapper']);
  const sapper = state.units.find((u) => u.heroClass === 'sapper')!;
  const enemies = state.units.filter((u) => u.team === 'enemy');
  // Connected water corridor at x=3, y=1..3
  state.grid[1][3].terrain = 'water';
  state.grid[2][3].terrain = 'water';
  state.grid[3][3].terrain = 'water';
  sapper.x = 2;
  sapper.y = 1;
  enemies[0].x = 3;
  enemies[0].y = 1;
  enemies[0].hp = 4;
  enemies[1].x = 3;
  enemies[1].y = 3;
  enemies[1].hp = 4;

  const ev = castHeroSkill(state, sapper.id, 0, { x: 3, y: 1 });
  assert.ok(ev.some((e) => e.type === 'conduct'));
  assert.equal(enemies[0].hp, 2);
  assert.equal(enemies[1].hp, 2);
  assert.ok(state.stats.chainReactions >= 1);
});

test('Sun Cleave ignites connected Oil pool chain reaction', () => {
  const state = createNewRun(['sunblade', 'warden', 'sapper']);
  const sunblade = state.units.find((u) => u.heroClass === 'sunblade')!;
  const enemy = state.units.find((u) => u.team === 'enemy')!;
  state.grid[2][2].terrain = 'stone';
  state.grid[2][3].terrain = 'stone';
  state.grid[2][4].terrain = 'stone';
  state.grid[2][3].hazard = 'oil';
  state.grid[2][4].hazard = 'oil';
  sunblade.x = 2;
  sunblade.y = 2;
  enemy.x = 3;
  enemy.y = 2;
  enemy.hp = 5;

  const ev = castHeroSkill(state, sunblade.id, 0, { x: 3, y: 2 });
  assert.ok(ev.some((e) => e.type === 'explode'));
  assert.equal(state.grid[2][3].hazard, 'fire');
  assert.equal(state.grid[2][4].hazard, 'fire');
  assert.equal(enemy.hp, 2); // 2 cleave + 1 inferno
});

test('pushing an enemy shifts its telegraphed intent position', () => {
  const state = createNewRun(['vanguard', 'warden', 'sapper']);
  const vanguard = state.units.find((u) => u.heroClass === 'vanguard')!;
  const enemy = state.units.find((u) => u.team === 'enemy')!;
  state.grid[2][2].terrain = 'stone';
  state.grid[2][3].terrain = 'stone';
  state.grid[2][4].terrain = 'stone';
  vanguard.x = 2;
  vanguard.y = 2;
  enemy.x = 3;
  enemy.y = 2;
  enemy.enemyClass = 'skirmisher';
  planEnemyIntents(state);
  const oldTargetX = enemy.intent!.target.x;

  castHeroSkill(state, vanguard.id, 0, { x: 3, y: 2 });
  assert.equal(enemy.x, 4);
  assert.equal(enemy.intent!.target.x, oldTargetX + 1);
});

test('resetCurrentTurn restores full turn state and decrements resetsLeft', () => {
  const state = createNewRun(['vanguard', 'warden', 'sapper']);
  const hero = state.units.find((u) => u.team === 'player')!;
  const startPos = { x: hero.x, y: hero.y };
  const reach = getReachableTiles(state, hero);
  moveHero(state, hero.id, reach[0]);
  assert.equal(hero.moved, true);

  const reset = resetCurrentTurn(state);
  const rHero = reset.units.find((u) => u.id === hero.id)!;
  assert.equal(rHero.x, startPos.x);
  assert.equal(rHero.y, startPos.y);
  assert.equal(rHero.moved, false);
  assert.equal(reset.resetsLeft, 0);
});

test('clearing all waves transitions to reward, and claiming advances sector', () => {
  const state = createNewRun(['vanguard', 'warden', 'sapper']);
  state.waveIndex = state.totalWaves - 1;
  for (const e of state.units.filter((u) => u.team === 'enemy')) e.hp = 0;

  const done = checkPostActionOutcome(state);
  assert.equal(done, true);
  assert.equal(state.phase, 'reward');
  assert.equal(state.rewardChoices.length, 3);

  const nextSector = claimRewardAndAdvance(state, state.rewardChoices[0]);
  assert.equal(nextSector.sectorIndex, 1);
  assert.equal(nextSector.phase, 'playing');
  assert.equal(nextSector.relics.length, 1);
});

test('enemy turn intent damages Heartstone and triggers defeat at 0 HP', () => {
  const state = createNewRun(['vanguard', 'warden', 'sapper']);
  state.heartstoneHp = 1;
  const enemy = state.units.find((u) => u.team === 'enemy')!;
  enemy.enemyClass = 'skirmisher';
  enemy.x = state.heartstonePos.x;
  enemy.y = state.heartstonePos.y - 1;
  enemy.intent = {
    kind: 'melee',
    target: { ...state.heartstonePos },
    dir: { x: 0, y: 1 },
    damage: 1,
    label: 'Slash',
    affectedTiles: [{ ...state.heartstonePos }],
  };

  executeSingleEnemyIntent(state, enemy.id);
  assert.equal(state.heartstoneHp, 0);
  checkPostActionOutcome(state);
  assert.equal(state.phase, 'defeat');
});

test('startNextPlayerTurn refreshes hero movement and actions', () => {
  const state = createNewRun(['vanguard', 'warden', 'sapper']);
  const hero = state.units.find((u) => u.team === 'player')!;
  hero.moved = true;
  hero.acted = true;
  startNextPlayerTurn(state);
  const refreshed = state.units.find((u) => u.id === hero.id)!;
  assert.equal(refreshed.moved, false);
  assert.equal(refreshed.acted, false);
  assert.equal(state.turn, 2);
});

test('telegraphed emerging spawns can be blocked for 1 dmg and +20 score', () => {
  const state = createNewRun(['vanguard', 'warden', 'sapper']);
  assert.ok(state.pendingSpawns.length > 0);
  const rift = state.pendingSpawns[0]!;
  const hero = state.units.find((u) => u.team === 'player')!;
  hero.x = rift.x;
  hero.y = rift.y;
  hero.shield = 0;
  const hpBefore = hero.hp;
  const scoreBefore = state.stats.score;

  const events = startNextPlayerTurn(state);
  assert.ok(events.some((e) => e.type === 'spawn_block'));
  assert.equal(hero.hp, hpBefore - 1);
  assert.ok(state.stats.score > scoreBefore);
  assert.ok(state.pendingSpawns.some((s) => s.x === rift.x && s.y === rift.y));
});

test('classifyEnemyIntent distinguishes heartstone, hero, enemy_ff, and miss', () => {
  const state = createNewRun(['vanguard', 'warden', 'sapper']);
  const enemies = state.units.filter((u) => u.team === 'enemy');
  const e1 = enemies[0]!;
  const e2 = enemies[1]!;
  e1.intent = {
    kind: 'melee',
    target: { ...state.heartstonePos },
    dir: { x: 0, y: 1 },
    damage: 1,
    label: 'Slash',
    affectedTiles: [{ ...state.heartstonePos }],
  };
  assert.equal(classifyEnemyIntent(state, e1), 'heartstone');

  e1.intent.affectedTiles = [{ x: e2.x, y: e2.y }];
  e1.intent.target = { x: e2.x, y: e2.y };
  assert.equal(classifyEnemyIntent(state, e1), 'enemy_ff');

  e1.intent.affectedTiles = [{ x: 0, y: 6 }];
  e1.intent.target = { x: 0, y: 6 };
  assert.equal(classifyEnemyIntent(state, e1), 'miss');
});

