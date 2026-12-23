import { ALL_RELIC_IDS, ENEMY_DEFS, HERO_DEFS, SECTORS } from './data.js';
import type {
  ActionEvent,
  BattleSnapshot,
  BattleState,
  EnemyClassId,
  EnemyIntent,
  HeroClassId,
  PendingSpawn,
  Pos,
  PreviewSummary,
  RelicId,
  SectorBlueprint,
  SkillDef,
  SynergyStatus,
  Tile,
  Unit,
} from './types.js';

export const GRID_SIZE = 7;
export const DIRS: Pos[] = [
  { x: 1, y: 0 },
  { x: -1, y: 0 },
  { x: 0, y: 1 },
  { x: 0, y: -1 },
];

export function inBounds(x: number, y: number, size = GRID_SIZE): boolean {
  return x >= 0 && y >= 0 && x < size && y < size;
}

export function manhattan(a: Pos, b: Pos): number {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
}

export function posKey(x: number, y: number): string {
  return `${x},${y}`;
}

export function computeSynergies(squad: [HeroClassId, HeroClassId, HeroClassId]): SynergyStatus {
  let sunwardCount = 0;
  let verdantCount = 0;
  let clockworkCount = 0;
  for (const h of squad) {
    const o = HERO_DEFS[h].order;
    if (o === 'sunward') sunwardCount++;
    else if (o === 'verdant') verdantCount++;
    else clockworkCount++;
  }
  return {
    sunwardCount,
    verdantCount,
    clockworkCount,
    aegisDawn: sunwardCount >= 2,
    livingSoil: verdantCount >= 2,
    overclock: clockworkCount >= 2,
    triadHarmony: sunwardCount >= 1 && verdantCount >= 1 && clockworkCount >= 1,
  };
}

export function hasRelic(state: Pick<BattleState, 'relics'>, id: RelicId): boolean {
  return state.relics.includes(id);
}

export function cloneGrid(grid: Tile[][]): Tile[][] {
  return grid.map((row) => row.map((t) => ({ ...t })));
}

export function cloneUnits(units: Unit[]): Unit[] {
  return units.map((u) => ({
    ...u,
    facing: { ...u.facing },
    intent: u.intent
      ? {
          ...u.intent,
          target: { ...u.intent.target },
          dir: { ...u.intent.dir },
          affectedTiles: u.intent.affectedTiles.map((p) => ({ ...p })),
        }
      : undefined,
  }));
}

export function getUnitAt(units: Unit[], x: number, y: number): Unit | undefined {
  return units.find((u) => u.hp > 0 && u.x === x && u.y === y);
}

export function isPassableTerrain(tile: Tile): boolean {
  return tile.terrain !== 'chasm' && tile.terrain !== 'pillar' && tile.terrain !== 'heartstone';
}

export function isSolidObstacle(tile: Tile): boolean {
  return tile.terrain === 'pillar' || tile.terrain === 'heartstone';
}

function buildGridFromBlueprint(bp: SectorBlueprint): Tile[][] {
  const grid: Tile[][] = [];
  for (let y = 0; y < GRID_SIZE; y++) {
    const row: Tile[] = [];
    const chars = bp.gridRows[y] ?? '.......';
    for (let x = 0; x < GRID_SIZE; x++) {
      const ch = chars[x] ?? '.';
      let terrain: Tile['terrain'] = 'meadow';
      let pillarHp: number | undefined;
      let elevation = 0;
      if (ch === 'S') {
        terrain = 'stone';
        elevation = 0.04;
      } else if (ch === 'F') {
        terrain = 'forest';
        elevation = 0.02;
      } else if (ch === 'W') {
        terrain = 'water';
        elevation = -0.14;
      } else if (ch === 'C') {
        terrain = 'chasm';
        elevation = -0.9;
      } else if (ch === 'P') {
        terrain = 'pillar';
        pillarHp = 2;
        elevation = 0.08;
      } else if (ch === 'H') {
        terrain = 'heartstone';
        elevation = 0.1;
      }
      row.push({
        x,
        y,
        terrain,
        hazard: 'none',
        pillarHp,
        elevation,
        decorSeed: ((x * 37 + y * 73 + bp.id * 19) % 97) / 97,
      });
    }
    grid.push(row);
  }
  for (const p of bp.oilTiles) {
    const t = grid[p.y]?.[p.x];
    if (t && isPassableTerrain(t)) t.hazard = 'oil';
  }
  for (const p of bp.crackedTiles) {
    const t = grid[p.y]?.[p.x];
    if (t && isPassableTerrain(t)) t.hazard = 'cracked';
  }
  for (const p of bp.bloomTiles) {
    const t = grid[p.y]?.[p.x];
    if (t && isPassableTerrain(t)) t.hazard = 'bloom';
  }
  return grid;
}

export function loadBestScore(): number {
  try {
    if (typeof localStorage === 'undefined') return 0;
    return Number(localStorage.getItem('triad_shattered_best') ?? '0') || 0;
  } catch {
    return 0;
  }
}

export function saveBestScore(score: number): void {
  try {
    if (typeof localStorage === 'undefined') return;
    const prev = loadBestScore();
    if (score > prev) localStorage.setItem('triad_shattered_best', String(Math.round(score)));
  } catch {
    // ignore storage failures
  }
}

let uidSeq = 1;
export function nextUid(prefix: string): string {
  return `${prefix}_${uidSeq++}`;
}

export function createSnapshot(state: BattleState): BattleSnapshot {
  return {
    grid: cloneGrid(state.grid),
    units: cloneUnits(state.units),
    pendingSpawns: state.pendingSpawns.map((s) => ({ ...s })),
    heartstoneHp: state.heartstoneHp,
    heartstoneMaxHp: state.heartstoneMaxHp,
    turn: state.turn,
    waveIndex: state.waveIndex,
    stats: { ...state.stats },
    overclockUsedThisTurn: state.overclockUsedThisTurn,
    briarSeedUsedThisTurn: state.briarSeedUsedThisTurn,
  };
}

export function restoreSnapshot(state: BattleState, snap: BattleSnapshot): BattleState {
  return {
    ...state,
    grid: cloneGrid(snap.grid),
    units: cloneUnits(snap.units),
    pendingSpawns: snap.pendingSpawns.map((s) => ({ ...s })),
    heartstoneHp: snap.heartstoneHp,
    heartstoneMaxHp: snap.heartstoneMaxHp,
    turn: snap.turn,
    waveIndex: snap.waveIndex,
    stats: { ...snap.stats },
    overclockUsedThisTurn: snap.overclockUsedThisTurn,
    briarSeedUsedThisTurn: snap.briarSeedUsedThisTurn,
    hoverPos: null,
  };
}

export function createNewRun(
  squadClasses: [HeroClassId, HeroClassId, HeroClassId],
  startPhase: BattleState['phase'] = 'playing'
): BattleState {
  const synergies = computeSynergies(squadClasses);
  const initialStats = {
    sectorsCleared: 0,
    totalTurns: 0,
    enemiesDefeated: 0,
    slams: 0,
    abyssDrops: 0,
    chainReactions: 0,
    damageToHeartstone: 0,
    score: 0,
    bestScore: loadBestScore(),
  };
  const base = createSectorState(0, squadClasses, [], 5, 5, synergies, initialStats, startPhase);
  return base;
}

export function createSectorState(
  sectorIndex: number,
  squadClasses: [HeroClassId, HeroClassId, HeroClassId],
  relics: RelicId[],
  heartstoneHp: number,
  heartstoneMaxHp: number,
  synergies: SynergyStatus,
  stats: BattleState['stats'],
  phase: BattleState['phase'] = 'playing'
): BattleState {
  const bp = SECTORS[Math.min(sectorIndex, SECTORS.length - 1)]!;
  const grid = buildGridFromBlueprint(bp);
  const units: Unit[] = [];
  const galeBonus = relics.includes('gale_feather') ? 1 : 0;

  squadClasses.forEach((cls, idx) => {
    const def = HERO_DEFS[cls];
    const spawn = bp.heroSpawns[idx]!;
    const startTile = grid[spawn.y]![spawn.x]!;
    const verdantBonus = synergies.livingSoil && (startTile.terrain === 'forest' || startTile.hazard === 'bloom') ? 1 : 0;
    units.push({
      id: `hero_${idx}_${cls}`,
      team: 'player',
      name: def.name,
      heroClass: cls,
      order: def.order,
      x: spawn.x,
      y: spawn.y,
      hp: def.maxHp,
      maxHp: def.maxHp,
      shield: synergies.aegisDawn ? 1 : 0,
      moveRange: def.moveRange + galeBonus + verdantBonus,
      moved: false,
      acted: false,
      facing: { x: 0, y: -1 },
    });
  });

  // Spawn wave 0
  const wave0 = bp.waves[0]!;
  for (const e of wave0.enemies) {
    const def = ENEMY_DEFS[e.enemyClass];
    units.push({
      id: nextUid('en'),
      team: 'enemy',
      name: def.name,
      enemyClass: e.enemyClass,
      x: e.x,
      y: e.y,
      hp: def.maxHp,
      maxHp: def.maxHp,
      shield: 0,
      moveRange: def.moveRange,
      moved: false,
      acted: false,
      facing: { x: 0, y: 1 },
      isBoss: def.isBoss,
    });
  }

  const state: BattleState = {
    phase,
    gridSize: GRID_SIZE,
    grid,
    units,
    sectorIndex,
    sectorName: bp.name,
    sectorSubtitle: bp.subtitle,
    biome: bp.biome,
    turn: 1,
    waveIndex: 0,
    totalWaves: bp.waves.length,
    pendingSpawns: [],
    heartstonePos: { ...bp.heartstonePos },
    heartstoneHp,
    heartstoneMaxHp,
    squadClasses,
    relics: [...relics],
    rewardChoices: [],
    synergies,
    resetsLeft: 1 + (relics.includes('chrono_lens') ? 1 : 0),
    turnStartSnapshot: null,
    undoStack: [],
    overclockUsedThisTurn: false,
    briarSeedUsedThisTurn: false,
    selectedUnitId: units[0]?.id ?? null,
    actionMode: 'move',
    hoverPos: null,
    isEnemyActing: false,
    stats: { ...stats },
    bannerText: `Isle ${bp.id} · ${bp.name}`,
  };

  queueNextWaveTelegraphs(state);
  planEnemyIntents(state);
  state.turnStartSnapshot = createSnapshot(state);
  return state;
}

export function getReachableTiles(state: Pick<BattleState, 'grid' | 'units'>, unit: Unit): Pos[] {
  if (unit.moved) return [];
  const visited = new Map<string, number>();
  const queue: Array<{ x: number; y: number; dist: number }> = [{ x: unit.x, y: unit.y, dist: 0 }];
  visited.set(posKey(unit.x, unit.y), 0);
  const result: Pos[] = [];

  while (queue.length > 0) {
    const cur = queue.shift()!;
    if (cur.dist > 0 && !getUnitAt(state.units, cur.x, cur.y)) {
      result.push({ x: cur.x, y: cur.y });
    }
    if (cur.dist >= unit.moveRange) continue;

    for (const d of DIRS) {
      const nx = cur.x + d.x;
      const ny = cur.y + d.y;
      if (!inBounds(nx, ny)) continue;
      const tile = state.grid[ny]?.[nx];
      if (!tile || !isPassableTerrain(tile)) continue;
      const occ = getUnitAt(state.units, nx, ny);
      // Can pass through allies, blocked by enemies
      if (occ && occ.team !== unit.team) continue;
      const k = posKey(nx, ny);
      const nextDist = cur.dist + 1;
      if ((visited.get(k) ?? Infinity) > nextDist) {
        visited.set(k, nextDist);
        queue.push({ x: nx, y: ny, dist: nextDist });
      }
    }
  }
  return result;
}

export function getSkillTargets(state: Pick<BattleState, 'grid' | 'units'>, unit: Unit, skill: SkillDef): Pos[] {
  const result: Pos[] = [];
  for (let y = 0; y < GRID_SIZE; y++) {
    for (let x = 0; x < GRID_SIZE; x++) {
      const d = manhattan(unit, { x, y });
      if (d < skill.minRange || d > skill.maxRange) continue;
      if (skill.targetMode === 'adjacent' && d !== 1) continue;
      if (skill.targetMode === 'line') {
        if (x !== unit.x && y !== unit.y) continue;
      }
      if (skill.targetMode === 'self_or_ally') {
        const u = getUnitAt(state.units, x, y);
        if (!u || u.team !== unit.team) continue;
      }
      if (skill.targetMode === 'any_unit') {
        const u = getUnitAt(state.units, x, y);
        if (!u || u.id === unit.id) continue;
      }
      result.push({ x, y });
    }
  }
  return result;
}

export function getUnitSkills(unit: Unit): SkillDef[] {
  if (unit.team !== 'player' || !unit.heroClass) return [];
  return [...HERO_DEFS[unit.heroClass].skills];
}

function unitDir(from: Pos, to: Pos): Pos {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (Math.abs(dx) >= Math.abs(dy)) return { x: Math.sign(dx) || 1, y: 0 };
  return { x: 0, y: Math.sign(dy) || 1 };
}

function computeSkillAffectedTiles(origin: Pos, target: Pos, skill: SkillDef): Pos[] {
  const dir = unitDir(origin, target);
  const tiles: Pos[] = [];
  const pushValid = (x: number, y: number) => {
    if (inBounds(x, y)) tiles.push({ x, y });
  };
  if (skill.aoe === 'cleave3') {
    const perp = { x: -dir.y, y: dir.x };
    pushValid(target.x, target.y);
    pushValid(target.x + perp.x, target.y + perp.y);
    pushValid(target.x - perp.x, target.y - perp.y);
  } else if (skill.aoe === 'cross') {
    pushValid(target.x, target.y);
    for (const d of DIRS) pushValid(target.x + d.x, target.y + d.y);
  } else if (skill.aoe === 'ring_push') {
    pushValid(target.x, target.y);
    for (const d of DIRS) pushValid(target.x + d.x, target.y + d.y);
  } else if (skill.aoe === 'line2') {
    pushValid(target.x, target.y);
    pushValid(target.x + dir.x, target.y + dir.y);
  } else {
    pushValid(target.x, target.y);
  }
  return tiles;
}

function addScore(state: BattleState, basePoints: number): void {
  const mult = state.synergies.triadHarmony ? 1.5 : 1;
  state.stats.score += Math.round(basePoints * mult);
  if (state.stats.score > state.stats.bestScore) {
    state.stats.bestScore = state.stats.score;
  }
}

function triggerHarmonyProc(state: BattleState, actor: Unit | undefined, events: ActionEvent[]): void {
  if (!actor || actor.team !== 'player' || !state.synergies.triadHarmony) return;
  if (actor.shield < 2) {
    actor.shield = Math.min(2, actor.shield + 1);
    events.push({ type: 'harmony_proc', pos: { x: actor.x, y: actor.y }, unitId: actor.id, text: 'HARMONY +1', color: '#F0B642' });
  }
}

function applyDamageToUnit(
  state: BattleState,
  target: Unit,
  amount: number,
  events: ActionEvent[],
  sourceActor?: Unit,
  reason = ''
): void {
  if (target.hp <= 0 || amount <= 0) return;
  let remaining = amount;
  if (target.shield > 0) {
    const absorbed = Math.min(target.shield, remaining);
    target.shield -= absorbed;
    remaining -= absorbed;
    if (absorbed > 0) {
      events.push({ type: 'shield', pos: { x: target.x, y: target.y }, targetId: target.id, amount: absorbed, text: `BLOCK ${absorbed}` });
    }
  }
  if (remaining > 0) {
    target.hp = Math.max(0, target.hp - remaining);
    events.push({
      type: 'damage',
      pos: { x: target.x, y: target.y },
      targetId: target.id,
      amount: remaining,
      text: reason ? `-${remaining} ${reason}` : `-${remaining}`,
    });
    if (target.hp <= 0) {
      events.push({ type: 'ko', pos: { x: target.x, y: target.y }, targetId: target.id, text: 'KO' });
      if (target.team === 'enemy') {
        state.stats.enemiesDefeated += 1;
        addScore(state, target.isBoss ? 120 : 25);
      }
    }
  }
  if (sourceActor && target.team === 'enemy' && target.hp <= 0) {
    // subtle reward handled elsewhere
  }
}

function damageHeartstone(state: BattleState, amount: number, events: ActionEvent[]): void {
  if (amount <= 0) return;
  state.heartstoneHp = Math.max(0, state.heartstoneHp - amount);
  state.stats.damageToHeartstone += amount;
  events.push({
    type: 'heartstone_hit',
    pos: { ...state.heartstonePos },
    amount,
    text: `HEART -${amount}`,
  });
}

function triggerIgnite(
  state: BattleState,
  x: number,
  y: number,
  events: ActionEvent[],
  actor: Unit | undefined,
  visited = new Set<string>()
): void {
  const k = posKey(x, y);
  if (!inBounds(x, y) || visited.has(k)) return;
  visited.add(k);
  const tile = state.grid[y]?.[x];
  if (!tile || tile.terrain === 'chasm' || tile.terrain === 'water') return;

  const isOil = tile.hazard === 'oil';
  const isForest = tile.terrain === 'forest';
  const bonus = hasRelic(state, 'alchemist_flask') ? 1 : 0;

  if (isOil || isForest) {
    tile.hazard = 'fire';
    if (isForest) tile.terrain = 'meadow';
    state.stats.chainReactions += 1;
    addScore(state, 20);
    events.push({
      type: 'explode',
      pos: { x, y },
      text: isOil ? 'INFERNO!' : 'WILDFIRE!',
      color: '#F26B3A',
    });
    triggerHarmonyProc(state, actor, events);

    const onTile = getUnitAt(state.units, x, y);
    if (onTile) applyDamageToUnit(state, onTile, 1 + bonus, events, actor, 'BURN');

    if (tile.terrain === 'pillar' && tile.pillarHp !== undefined) {
      damagePillar(state, x, y, 1, events);
    }

    // Chain to adjacent oil/forest
    for (const d of DIRS) {
      const nx = x + d.x;
      const ny = y + d.y;
      if (!inBounds(nx, ny)) continue;
      const nt = state.grid[ny]?.[nx];
      if (nt && (nt.hazard === 'oil' || nt.terrain === 'forest')) {
        triggerIgnite(state, nx, ny, events, actor, visited);
      }
    }
  } else if (tile.hazard === 'bloom') {
    tile.hazard = 'none';
    events.push({ type: 'ignite', pos: { x, y }, text: 'SCORCH' });
  } else {
    tile.hazard = 'fire';
    events.push({ type: 'ignite', pos: { x, y }, text: 'FIRE' });
  }
}

function triggerShockConduct(
  state: BattleState,
  startX: number,
  startY: number,
  baseDamage: number,
  events: ActionEvent[],
  actor: Unit | undefined
): void {
  const startTile = state.grid[startY]?.[startX];
  if (!startTile) return;

  const isWater = startTile.terrain === 'water';
  if (!isWater) {
    const u = getUnitAt(state.units, startX, startY);
    if (u && baseDamage > 0) applyDamageToUnit(state, u, baseDamage, events, actor, 'SHOCK');
    return;
  }

  // BFS flood-fill connected water tiles!
  const visited = new Set<string>([posKey(startX, startY)]);
  const queue: Pos[] = [{ x: startX, y: startY }];
  const bonus = hasRelic(state, 'storm_capacitor') ? 1 : 0;
  let waterCount = 0;

  while (queue.length > 0) {
    const p = queue.shift()!;
    waterCount++;
    events.push({
      type: 'conduct',
      pos: { x: p.x, y: p.y },
      text: waterCount === 1 ? 'CONDUCT!' : 'ZAP',
      color: '#5CC9F5',
    });
    const u = getUnitAt(state.units, p.x, p.y);
    if (u) {
      applyDamageToUnit(state, u, Math.max(1, baseDamage) + bonus, events, actor, 'SHOCK');
    }
    for (const d of DIRS) {
      const nx = p.x + d.x;
      const ny = p.y + d.y;
      const k = posKey(nx, ny);
      if (inBounds(nx, ny) && !visited.has(k) && state.grid[ny]?.[nx]?.terrain === 'water') {
        visited.add(k);
        queue.push({ x: nx, y: ny });
      }
    }
  }

  if (waterCount >= 2) {
    state.stats.chainReactions += 1;
    addScore(state, waterCount * 10);
    triggerHarmonyProc(state, actor, events);
  }
}

function damagePillar(state: BattleState, x: number, y: number, amount: number, events: ActionEvent[]): void {
  const tile = state.grid[y]?.[x];
  if (!tile || tile.terrain !== 'pillar') return;
  tile.pillarHp = Math.max(0, (tile.pillarHp ?? 2) - amount);
  if (tile.pillarHp <= 0) {
    tile.terrain = 'stone';
    tile.elevation = 0.04;
    tile.pillarHp = undefined;
    events.push({ type: 'pillar_break', pos: { x, y }, text: 'CRUMBLE' });
  }
}

function crackOrCollapse(state: BattleState, x: number, y: number, events: ActionEvent[], actor?: Unit): void {
  if (!inBounds(x, y)) return;
  const tile = state.grid[y]?.[x];
  if (!tile || tile.terrain === 'chasm' || tile.terrain === 'water' || tile.terrain === 'heartstone') return;
  if (tile.terrain === 'pillar') {
    damagePillar(state, x, y, 2, events);
    return;
  }
  if (tile.hazard === 'cracked') {
    tile.terrain = 'chasm';
    tile.hazard = 'none';
    tile.elevation = -0.9;
    state.stats.chainReactions += 1;
    addScore(state, 25);
    events.push({ type: 'collapse', pos: { x, y }, text: 'COLLAPSE!' });
    const u = getUnitAt(state.units, x, y);
    if (u) dropUnitInChasm(state, u, x, y, events, actor);
  } else {
    tile.hazard = 'cracked';
    events.push({ type: 'crack', pos: { x, y }, text: 'CRACK' });
  }
}

function dropUnitInChasm(
  state: BattleState,
  unit: Unit,
  x: number,
  y: number,
  events: ActionEvent[],
  actor?: Unit
): void {
  if (unit.isBoss) {
    // Boss takes heavy fall dmg and recovers back onto a safe tile
    applyDamageToUnit(state, unit, 4, events, actor, 'FALL');
    events.push({ type: 'fall_ko', pos: { x, y }, targetId: unit.id, text: 'STAGGER -4' });
    return;
  }
  unit.hp = 0;
  state.stats.abyssDrops += 1;
  addScore(state, 40);
  events.push({ type: 'fall_ko', pos: { x, y }, targetId: unit.id, text: 'DROP KO!', color: '#F7D89C' });
  if (unit.team === 'enemy') state.stats.enemiesDefeated += 1;
  triggerHarmonyProc(state, actor, events);
}

function displaceUnit(
  state: BattleState,
  unit: Unit,
  dir: Pos,
  distance: number,
  events: ActionEvent[],
  actor?: Unit
): { from: Pos; to: Pos; blocked: boolean; fall: boolean } {
  const from = { x: unit.x, y: unit.y };
  if (unit.hp <= 0 || distance <= 0) return { from, to: from, blocked: false, fall: false };

  // Anchor Greaves prevents heroes from being pushed
  if (unit.team === 'player' && hasRelic(state, 'anchor_greaves')) {
    return { from, to: from, blocked: false, fall: false };
  }

  const extraDist = actor?.team === 'player' && hasRelic(state, 'titan_gauntlets') ? 1 : 0;
  const totalSteps = distance + extraDist;
  const slamBonus = actor?.team === 'player' && hasRelic(state, 'impact_signet') ? 2 : 0;
  const slamDmg = (unit.team === 'player' && hasRelic(state, 'anchor_greaves') ? 0 : 1) + slamBonus;

  let blocked = false;
  let fall = false;

  for (let step = 0; step < totalSteps; step++) {
    const nx = unit.x + dir.x;
    const ny = unit.y + dir.y;

    // Pushed off the edge of the floating island = ABYSSAL DROP!
    if (!inBounds(nx, ny)) {
      if (!unit.isBoss) {
        fall = true;
        dropUnitInChasm(state, unit, unit.x, unit.y, events, actor);
        return { from, to: { x: nx, y: ny }, blocked: false, fall: true };
      } else {
        blocked = true;
        events.push({ type: 'slam', pos: { x: unit.x, y: unit.y }, targetId: unit.id, text: 'SLAM!' });
        applyDamageToUnit(state, unit, 1 + slamBonus, events, actor, 'SLAM');
        break;
      }
    }

    const nextTile = state.grid[ny]?.[nx];
    if (!nextTile) break;
    const blocker = getUnitAt(state.units, nx, ny);

    if (blocker) {
      blocked = true;
      state.stats.slams += 1;
      addScore(state, 15);
      events.push({ type: 'slam', pos: { x: nx, y: ny }, targetId: unit.id, text: 'SLAM!' });
      applyDamageToUnit(state, unit, Math.max(1, slamDmg), events, actor, 'SLAM');
      const blockerSlam = (blocker.team === 'player' && hasRelic(state, 'anchor_greaves') ? 0 : 1) + slamBonus;
      if (blockerSlam > 0) applyDamageToUnit(state, blocker, blockerSlam, events, actor, 'SLAM');
      triggerHarmonyProc(state, actor, events);

      if (hasRelic(state, 'voltaic_core')) {
        for (const d of DIRS) {
          const wx = blocker.x + d.x;
          const wy = blocker.y + d.y;
          if (inBounds(wx, wy) && state.grid[wy]?.[wx]?.terrain === 'water') {
            triggerShockConduct(state, wx, wy, 1, events, actor);
            break;
          }
        }
      }
      break;
    }

    if (isSolidObstacle(nextTile)) {
      blocked = true;
      state.stats.slams += 1;
      addScore(state, 15);
      events.push({ type: 'slam', pos: { x: nx, y: ny }, targetId: unit.id, text: 'SLAM!' });
      applyDamageToUnit(state, unit, Math.max(1, slamDmg), events, actor, 'SLAM');
      if (nextTile.terrain === 'pillar') damagePillar(state, nx, ny, 1, events);
      if (nextTile.terrain === 'heartstone') damageHeartstone(state, 1, events);
      triggerHarmonyProc(state, actor, events);
      break;
    }

    if (nextTile.terrain === 'chasm') {
      if (!unit.isBoss) {
        unit.x = nx;
        unit.y = ny;
        fall = true;
        dropUnitInChasm(state, unit, nx, ny, events, actor);
        return { from, to: { x: nx, y: ny }, blocked: false, fall: true };
      } else {
        blocked = true;
        applyDamageToUnit(state, unit, 2 + slamBonus, events, actor, 'EDGE');
        break;
      }
    }

    // Move unit onto tile
    unit.x = nx;
    unit.y = ny;
    events.push({ type: 'push', pos: { x: unit.x, y: unit.y }, toPos: { x: nx, y: ny }, targetId: unit.id });

    // Stepping into Fire while pushed deals burn!
    if (nextTile.hazard === 'fire') {
      applyDamageToUnit(state, unit, 1, events, actor, 'FIRE');
    } else if (nextTile.hazard === 'bloom' && unit.team === 'player' && unit.hp < unit.maxHp) {
      unit.hp = Math.min(unit.maxHp, unit.hp + 1);
      events.push({ type: 'heal', pos: { x: nx, y: ny }, targetId: unit.id, amount: 1, text: '+1' });
    }
  }

  return { from, to: { x: unit.x, y: unit.y }, blocked, fall };
}

function updateIntentAfterDisplacement(unit: Unit, oldPos: Pos): void {
  if (!unit.intent) return;
  const dx = unit.x - oldPos.x;
  const dy = unit.y - oldPos.y;
  if (dx === 0 && dy === 0) return;

  unit.intent.target = { x: unit.intent.target.x + dx, y: unit.intent.target.y + dy };
  unit.intent.affectedTiles = unit.intent.affectedTiles
    .map((p) => ({ x: p.x + dx, y: p.y + dy }))
    .filter((p) => inBounds(p.x, p.y));
}

function resolveSkillOnState(
  state: BattleState,
  actorId: string,
  skill: SkillDef,
  targetPos: Pos
): {
  events: ActionEvent[];
  pushArrows: PreviewSummary['pushArrows'];
  affectedTiles: Pos[];
} {
  const actor = state.units.find((u) => u.id === actorId && u.hp > 0);
  const events: ActionEvent[] = [];
  const pushArrows: PreviewSummary['pushArrows'] = [];
  if (!actor) return { events, pushArrows, affectedTiles: [] };

  actor.facing = unitDir(actor, targetPos);
  const affectedTiles = computeSkillAffectedTiles(actor, targetPos, skill);

  // Overclock passive (2+ Clockwork): first Shock/Swap deals +1 bonus dmg
  const overclockBonus =
    state.synergies.overclock &&
    !state.overclockUsedThisTurn &&
    (skill.element === 'shock' || skill.element === 'swap')
      ? 1
      : 0;

  if (skill.element === 'swap') {
    const other = getUnitAt(state.units, targetPos.x, targetPos.y);
    if (other && other.id !== actor.id) {
      const oldA = { x: actor.x, y: actor.y };
      const oldB = { x: other.x, y: other.y };
      actor.x = oldB.x;
      actor.y = oldB.y;
      other.x = oldA.x;
      other.y = oldA.y;
      if (other.team === 'enemy') {
        updateIntentAfterDisplacement(other, oldB);
        if (overclockBonus > 0) {
          applyDamageToUnit(state, other, overclockBonus, events, actor, 'OVERCLOCK');
          state.overclockUsedThisTurn = true;
        }
      }
      events.push({ type: 'swap', pos: oldA, toPos: oldB, unitId: actor.id, targetId: other.id, text: 'SWAP' });
      pushArrows.push({ from: oldA, to: oldB, kind: 'swap' });
      pushArrows.push({ from: oldB, to: oldA, kind: 'swap' });
    }
  } else {
    events.push({ type: 'attack', pos: { x: actor.x, y: actor.y }, toPos: targetPos, unitId: actor.id });

    // Solar Bulwark shield
    if (skill.element === 'shield' && skill.shieldAmount) {
      const ally = getUnitAt(state.units, targetPos.x, targetPos.y);
      if (ally && ally.team === actor.team) {
        ally.shield = Math.min(3, ally.shield + skill.shieldAmount);
        events.push({
          type: 'shield',
          pos: { x: ally.x, y: ally.y },
          targetId: ally.id,
          amount: skill.shieldAmount,
          text: `+${skill.shieldAmount} SHIELD`,
        });
      }
    }

    // Apply tile/unit effects on each affected tile
    for (const p of affectedTiles) {
      const isCenter = p.x === targetPos.x && p.y === targetPos.y;
      const tile = state.grid[p.y]?.[p.x];
      if (!tile) continue;
      const unit = getUnitAt(state.units, p.x, p.y);
      const oldPos = unit ? { x: unit.x, y: unit.y } : null;

      if (skill.element === 'bloom') {
        if (isPassableTerrain(tile) && tile.terrain !== 'water') {
          tile.hazard = 'bloom';
          events.push({ type: 'bloom', pos: { ...p }, text: isCenter ? 'BLOOM' : '' });
        }
        if (unit && unit.team === 'player') {
          if (unit.hp < unit.maxHp) {
            unit.hp = Math.min(unit.maxHp, unit.hp + 1);
            events.push({ type: 'heal', pos: { ...p }, targetId: unit.id, amount: 1, text: '+1' });
          }
        } else if (unit && unit.team === 'enemy' && skill.damage > 0) {
          applyDamageToUnit(state, unit, skill.damage, events, actor);
        }
        continue;
      }

      if (skill.element === 'oil') {
        if (isPassableTerrain(tile) && tile.terrain !== 'water') {
          if (tile.hazard === 'fire') {
            triggerIgnite(state, p.x, p.y, events, actor);
          } else {
            tile.hazard = 'oil';
            events.push({ type: 'oil', pos: { ...p }, text: isCenter ? 'OIL' : '' });
          }
        }
        if (unit && skill.damage > 0 && isCenter) {
          applyDamageToUnit(state, unit, skill.damage, events, actor);
        }
        continue;
      }

      if (skill.element === 'fire') {
        if (unit && skill.damage > 0) applyDamageToUnit(state, unit, skill.damage, events, actor);
        if (tile.terrain === 'pillar') damagePillar(state, p.x, p.y, skill.damage, events);
        triggerIgnite(state, p.x, p.y, events, actor);
      } else if (skill.element === 'shock') {
        const dmg = skill.damage + (isCenter ? overclockBonus : 0);
        if (overclockBonus > 0 && isCenter) state.overclockUsedThisTurn = true;
        triggerShockConduct(state, p.x, p.y, dmg, events, actor);
      } else if (skill.element === 'crack') {
        if (isCenter) {
          if (unit && skill.damage > 0) applyDamageToUnit(state, unit, skill.damage, events, actor);
          crackOrCollapse(state, p.x, p.y, events, actor);
        }
      } else if (skill.element === 'physical') {
        if (unit && skill.damage > 0) applyDamageToUnit(state, unit, skill.damage, events, actor);
        if (tile.terrain === 'pillar') damagePillar(state, p.x, p.y, 1, events);
        if (tile.hazard === 'cracked' && skill.damage >= 2) crackOrCollapse(state, p.x, p.y, events, actor);
      }

      // Push / Pull resolution
      if (skill.push && unit && unit.hp > 0) {
        let shouldPush = false;
        let dir: Pos = { x: 0, y: 0 };
        if (skill.aoe === 'ring_push') {
          if (!isCenter) {
            shouldPush = true;
            dir = unitDir(targetPos, p);
          }
        } else {
          shouldPush = true;
          dir = skill.push > 0 ? unitDir(actor, p) : unitDir(p, actor);
        }
        if (shouldPush && (dir.x !== 0 || dir.y !== 0)) {
          const dist = Math.abs(skill.push);
          const res = displaceUnit(state, unit, dir, dist, events, actor);
          if (res.to.x !== res.from.x || res.to.y !== res.from.y || res.blocked || res.fall) {
            pushArrows.push({
              from: res.from,
              to: res.to,
              kind: skill.push > 0 ? 'push' : 'pull',
              blocked: res.blocked,
              fall: res.fall,
            });
          }
          if (unit.team === 'enemy' && oldPos && unit.hp > 0) {
            updateIntentAfterDisplacement(unit, oldPos);
          }
        }
      }
    }
  }

  // Verdant Idol relic: first skill spawns bloom under caster
  if (actor.team === 'player' && hasRelic(state, 'verdant_idol') && !state.briarSeedUsedThisTurn) {
    state.briarSeedUsedThisTurn = true;
    const tile = state.grid[actor.y]?.[actor.x];
    if (tile && isPassableTerrain(tile) && tile.terrain !== 'water') {
      tile.hazard = 'bloom';
      events.push({ type: 'bloom', pos: { x: actor.x, y: actor.y }, text: 'BLOOM' });
    }
  }

  actor.acted = true;
  actor.moved = true;
  return { events, pushArrows, affectedTiles };
}

export function previewSkill(
  state: BattleState,
  actorId: string,
  skillIndex: 0 | 1,
  targetPos: Pos
): PreviewSummary {
  const actor = state.units.find((u) => u.id === actorId && u.hp > 0);
  if (!actor || actor.acted || actor.team !== 'player' || !actor.heroClass) {
    return { valid: false, events: [], affectedTiles: [], pushArrows: [], callouts: [], friendlyFire: false, heartstoneDanger: false, summaryText: '' };
  }
  const skill = HERO_DEFS[actor.heroClass].skills[skillIndex];
  const validTargets = getSkillTargets(state, actor, skill);
  const valid = validTargets.some((p) => p.x === targetPos.x && p.y === targetPos.y);
  if (!valid) {
    return { valid: false, events: [], affectedTiles: [], pushArrows: [], callouts: [], friendlyFire: false, heartstoneDanger: false, summaryText: '' };
  }

  const clone: BattleState = {
    ...state,
    grid: cloneGrid(state.grid),
    units: cloneUnits(state.units),
    stats: { ...state.stats },
  };
  const { events, pushArrows, affectedTiles } = resolveSkillOnState(clone, actorId, skill, targetPos);

  let friendlyFire = false;
  let heartstoneDanger = false;
  const callouts: PreviewSummary['callouts'] = [];
  const summaryParts: string[] = [];

  for (const ev of events) {
    if (ev.type === 'heartstone_hit') {
      heartstoneDanger = true;
      callouts.push({ pos: ev.pos, text: ev.text ?? 'HEART!', tone: 'warn' });
    } else if (ev.type === 'damage') {
      const targetUnit = state.units.find((u) => u.id === ev.targetId);
      if (targetUnit?.team === 'player') friendlyFire = true;
      callouts.push({ pos: ev.pos, text: `-${ev.amount}`, tone: targetUnit?.team === 'player' ? 'warn' : 'damage' });
    } else if (ev.type === 'slam') {
      callouts.push({ pos: ev.pos, text: 'SLAM!', tone: 'slam' });
      if (!summaryParts.includes('Wall Slam')) summaryParts.push('Wall Slam');
    } else if (ev.type === 'fall_ko') {
      callouts.push({ pos: ev.pos, text: ev.text ?? 'DROP KO!', tone: 'fall' });
      if (!summaryParts.includes('Abyss Drop')) summaryParts.push('Abyss Drop');
    } else if (ev.type === 'explode') {
      callouts.push({ pos: ev.pos, text: ev.text ?? 'INFERNO!', tone: 'chain' });
      if (!summaryParts.includes('Inferno Chain')) summaryParts.push('Inferno Chain');
    } else if (ev.type === 'conduct') {
      callouts.push({ pos: ev.pos, text: 'ZAP', tone: 'chain' });
      if (!summaryParts.includes('Water Conduct')) summaryParts.push('Water Conduct');
    } else if (ev.type === 'collapse') {
      callouts.push({ pos: ev.pos, text: 'COLLAPSE!', tone: 'slam' });
      if (!summaryParts.includes('Collapse')) summaryParts.push('Collapse');
    } else if (ev.type === 'heal') {
      callouts.push({ pos: ev.pos, text: `+${ev.amount}`, tone: 'heal' });
    } else if (ev.type === 'shield') {
      callouts.push({ pos: ev.pos, text: `+${ev.amount} SHD`, tone: 'shield' });
    }
  }

  if (friendlyFire) summaryParts.unshift('Friendly Fire!');
  if (heartstoneDanger) summaryParts.unshift('Heartstone Risk!');

  // Highlight if this action redirects an enemy into hitting another enemy OR lands on a spawn rift!
  for (const arrow of pushArrows) {
    if (state.pendingSpawns.some((s) => s.x === arrow.to.x && s.y === arrow.to.y) && !arrow.fall) {
      callouts.push({ pos: arrow.to, text: 'BLOCK RIFT', tone: 'fall' });
      if (!summaryParts.includes('Spawn Block Setup')) summaryParts.push('Spawn Block Setup');
    }
  }
  for (const enemyAfter of clone.units) {
    if (enemyAfter.team !== 'enemy' || enemyAfter.hp <= 0 || !enemyAfter.intent) continue;
    const before = state.units.find((u) => u.id === enemyAfter.id);
    if (!before) continue;
    const statusBefore = classifyEnemyIntent(state, before);
    const statusAfter = classifyEnemyIntent(clone, enemyAfter);
    if (statusBefore !== 'enemy_ff' && statusAfter === 'enemy_ff') {
      callouts.push({ pos: enemyAfter.intent.target, text: 'ALLY HIT!', tone: 'chain' });
      if (!summaryParts.includes('Redirected Shot')) summaryParts.push('Redirected Shot');
    } else if ((statusBefore === 'heartstone' || statusBefore === 'hero') && statusAfter === 'miss') {
      callouts.push({ pos: { x: enemyAfter.x, y: enemyAfter.y }, text: 'DEFLECTED!', tone: 'shield' });
      if (!summaryParts.includes('Threat Deflected')) summaryParts.push('Threat Deflected');
    }
  }

  return {
    valid: true,
    events,
    affectedTiles,
    pushArrows,
    callouts,
    friendlyFire,
    heartstoneDanger,
    summaryText: summaryParts.length > 0 ? summaryParts.join(' · ') : skill.shortRole,
  };
}

export function moveHero(state: BattleState, heroId: string, dest: Pos): ActionEvent[] {
  const hero = state.units.find((u) => u.id === heroId && u.hp > 0 && u.team === 'player');
  if (!hero || hero.moved) return [];
  const reachable = getReachableTiles(state, hero);
  if (!reachable.some((p) => p.x === dest.x && p.y === dest.y)) return [];

  state.undoStack.push(createSnapshot(state));
  const from = { x: hero.x, y: hero.y };
  hero.facing = unitDir(from, dest);
  hero.x = dest.x;
  hero.y = dest.y;
  hero.moved = true;
  const events: ActionEvent[] = [{ type: 'move', pos: from, toPos: { ...dest }, unitId: hero.id }];

  const tile = state.grid[dest.y]?.[dest.x];
  if (tile && tile.hazard === 'fire') {
    applyDamageToUnit(state, hero, 1, events, hero, 'FIRE');
  } else if (tile && tile.hazard === 'bloom' && hero.hp < hero.maxHp) {
    hero.hp = Math.min(hero.maxHp, hero.hp + 1);
    events.push({ type: 'heal', pos: { ...dest }, targetId: hero.id, amount: 1, text: '+1' });
  }
  return events;
}

export function castHeroSkill(state: BattleState, heroId: string, skillIndex: 0 | 1, targetPos: Pos): ActionEvent[] {
  const hero = state.units.find((u) => u.id === heroId && u.hp > 0 && u.team === 'player');
  if (!hero || hero.acted || !hero.heroClass) return [];
  const skill = HERO_DEFS[hero.heroClass].skills[skillIndex];
  if (!getSkillTargets(state, hero, skill).some((p) => p.x === targetPos.x && p.y === targetPos.y)) return [];

  state.undoStack.push(createSnapshot(state));
  const { events } = resolveSkillOnState(state, heroId, skill, targetPos);
  checkPostActionOutcome(state);
  return events;
}

export function undoLastStep(state: BattleState): BattleState {
  if (state.undoStack.length === 0 || state.isEnemyActing) return state;
  const snap = state.undoStack.pop()!;
  return restoreSnapshot(state, snap);
}

export function resetCurrentTurn(state: BattleState): BattleState {
  if (!state.turnStartSnapshot || state.resetsLeft <= 0 || state.isEnemyActing) return state;
  const restored = restoreSnapshot(state, state.turnStartSnapshot);
  restored.resetsLeft = state.resetsLeft - 1;
  restored.undoStack = [];
  restored.bannerText = 'Turn Reset';
  return restored;
}

function buildEnemyIntent(state: BattleState, enemy: Unit): EnemyIntent | undefined {
  const players = state.units.filter((u) => u.team === 'player' && u.hp > 0);
  const targetPool: Array<{ pos: Pos; priority: number }> = [
    ...players.map((p) => ({ pos: { x: p.x, y: p.y }, priority: manhattan(enemy, p) })),
    { pos: { ...state.heartstonePos }, priority: manhattan(enemy, state.heartstonePos) + 0.4 },
  ];
  targetPool.sort((a, b) => a.priority - b.priority);
  const chosen = targetPool[0]?.pos;
  if (!chosen) return undefined;

  const dir = unitDir(enemy, chosen);
  const cls = enemy.enemyClass ?? 'skirmisher';

  if (cls === 'colossus') {
    const t = { x: enemy.x + dir.x, y: enemy.y + dir.y };
    const affected: Pos[] = [];
    if (inBounds(t.x, t.y)) affected.push(t);
    for (const d of DIRS) {
      const p = { x: t.x + d.x, y: t.y + d.y };
      if (inBounds(p.x, p.y)) affected.push(p);
    }
    return { kind: 'boss_cross', target: t, dir, damage: 2, label: 'Meteor Slam', affectedTiles: affected, push: 1 };
  }
  if (cls === 'bomber') {
    const affected: Pos[] = [chosen];
    return { kind: 'artillery', target: { ...chosen }, dir, damage: 1, label: 'Cinder Lob', affectedTiles: affected };
  }
  if (cls === 'leech') {
    const affected: Pos[] = [];
    for (let i = 1; i <= 4; i++) {
      const p = { x: enemy.x + dir.x * i, y: enemy.y + dir.y * i };
      if (!inBounds(p.x, p.y)) break;
      affected.push(p);
      if (getUnitAt(state.units, p.x, p.y) || (state.grid[p.y]?.[p.x] && isSolidObstacle(state.grid[p.y]![p.x]!))) break;
    }
    return { kind: 'shock_line', target: affected[affected.length - 1] ?? chosen, dir, damage: 1, label: 'Volt Ray', affectedTiles: affected };
  }
  if (cls === 'lancer') {
    const affected: Pos[] = [];
    for (let i = 1; i <= 2; i++) {
      const p = { x: enemy.x + dir.x * i, y: enemy.y + dir.y * i };
      if (inBounds(p.x, p.y)) affected.push(p);
    }
    return { kind: 'line2', target: { x: enemy.x + dir.x, y: enemy.y + dir.y }, dir, damage: 1, label: 'Pike Thrust', affectedTiles: affected, push: 1 };
  }
  // skirmisher
  const t = { x: enemy.x + dir.x, y: enemy.y + dir.y };
  return {
    kind: 'melee',
    target: t,
    dir,
    damage: 1,
    label: 'Slash',
    affectedTiles: inBounds(t.x, t.y) ? [t] : [],
  };
}

export function planEnemyIntents(state: BattleState): void {
  for (const u of state.units) {
    if (u.team !== 'enemy' || u.hp <= 0) continue;
    u.intent = buildEnemyIntent(state, u);
  }
}

export function moveEnemiesBeforePlanning(state: BattleState): ActionEvent[] {
  const events: ActionEvent[] = [];
  const enemies = state.units.filter((u) => u.team === 'enemy' && u.hp > 0);
  for (const e of enemies) {
    const targets = [
      ...state.units.filter((u) => u.team === 'player' && u.hp > 0).map((p) => ({ x: p.x, y: p.y })),
      state.heartstonePos,
    ];
    if (targets.length === 0) break;
    // Choose reachable tile closest to nearest hero/heartstone
    e.moved = false;
    const reachable = getReachableTiles(state, e);
    let best: Pos = { x: e.x, y: e.y };
    let bestDist = Math.min(...targets.map((t) => manhattan(e, t)));
    if (bestDist <= 1 && e.enemyClass !== 'bomber') continue;

    for (const p of reachable) {
      const minD = Math.min(...targets.map((t) => manhattan(p, t)));
      const pref = e.enemyClass === 'bomber' ? Math.abs(minD - 3) : minD;
      const curPref = e.enemyClass === 'bomber' ? Math.abs(bestDist - 3) : bestDist;
      if (pref < curPref) {
        best = p;
        bestDist = minD;
      }
    }
    if (best.x !== e.x || best.y !== e.y) {
      events.push({ type: 'move', pos: { x: e.x, y: e.y }, toPos: best, unitId: e.id });
      e.facing = unitDir(e, best);
      e.x = best.x;
      e.y = best.y;
    }
    e.moved = true;
  }
  return events;
}

export function executeSingleEnemyIntent(state: BattleState, enemyId: string): ActionEvent[] {
  const enemy = state.units.find((u) => u.id === enemyId && u.hp > 0 && u.team === 'enemy');
  const events: ActionEvent[] = [];
  if (!enemy || !enemy.intent) return events;

  const intent = enemy.intent;
  enemy.facing = { ...intent.dir };
  events.push({ type: 'attack', pos: { x: enemy.x, y: enemy.y }, toPos: { ...intent.target }, unitId: enemy.id });

  for (const p of intent.affectedTiles) {
    if (!inBounds(p.x, p.y)) continue;
    const tile = state.grid[p.y]?.[p.x];
    const targetUnit = getUnitAt(state.units, p.x, p.y);

    if (tile && tile.terrain === 'heartstone') {
      damageHeartstone(state, intent.damage, events);
    } else if (tile && tile.terrain === 'pillar') {
      damagePillar(state, p.x, p.y, 1, events);
    }

    if (intent.kind === 'shock_line') {
      triggerShockConduct(state, p.x, p.y, intent.damage, events, enemy);
    } else if (intent.kind === 'artillery') {
      if (targetUnit) applyDamageToUnit(state, targetUnit, intent.damage, events, enemy);
      triggerIgnite(state, p.x, p.y, events, enemy);
    } else if (intent.kind === 'boss_cross') {
      if (targetUnit && targetUnit.id !== enemy.id) {
        applyDamageToUnit(state, targetUnit, intent.damage, events, enemy);
        if (intent.push) displaceUnit(state, targetUnit, unitDir(intent.target, p), intent.push, events, enemy);
      }
      crackOrCollapse(state, p.x, p.y, events, enemy);
    } else {
      if (targetUnit && targetUnit.id !== enemy.id) {
        applyDamageToUnit(state, targetUnit, intent.damage, events, enemy);
        if (intent.push) displaceUnit(state, targetUnit, intent.dir, intent.push, events, enemy);
      }
    }
  }

  enemy.intent = undefined;
  return events;
}

export function classifyEnemyIntent(
  state: Pick<BattleState, 'grid' | 'units' | 'heartstonePos'>,
  enemy: Unit
): 'heartstone' | 'hero' | 'enemy_ff' | 'pillar' | 'miss' {
  if (!enemy.intent) return 'miss';
  let hitsHero = false;
  let hitsEnemy = false;
  let hitsPillar = false;
  for (const p of enemy.intent.affectedTiles) {
    if (!inBounds(p.x, p.y)) continue;
    const tile = state.grid[p.y]?.[p.x];
    if (tile?.terrain === 'heartstone') return 'heartstone';
    const occ = getUnitAt(state.units, p.x, p.y);
    if (occ && occ.id !== enemy.id) {
      if (occ.team === 'player') hitsHero = true;
      else if (occ.team === 'enemy') hitsEnemy = true;
    } else if (tile?.terrain === 'pillar') {
      hitsPillar = true;
    }
  }
  if (hitsHero) return 'hero';
  if (hitsEnemy) return 'enemy_ff';
  if (hitsPillar) return 'pillar';
  return 'miss';
}

function findSafeSpawnTile(state: BattleState, prefX: number, prefY: number, reserved: Set<string>): Pos {
  const pref = state.grid[prefY]?.[prefX];
  if (inBounds(prefX, prefY) && pref && isPassableTerrain(pref) && !reserved.has(posKey(prefX, prefY))) {
    return { x: prefX, y: prefY };
  }
  for (let y = 0; y < GRID_SIZE; y++) {
    for (let x = 0; x < GRID_SIZE; x++) {
      const cand = state.grid[y]?.[x];
      const k = posKey(x, y);
      if (cand && isPassableTerrain(cand) && !reserved.has(k) && !getUnitAt(state.units, x, y)) {
        return { x, y };
      }
    }
  }
  return { x: prefX, y: prefY };
}

export function queueNextWaveTelegraphs(state: BattleState): void {
  const bp = SECTORS[state.sectorIndex];
  if (!bp || state.pendingSpawns.length > 0 || state.waveIndex + 1 >= bp.waves.length) return;
  const wave = bp.waves[state.waveIndex + 1]!;
  const reserved = new Set<string>();
  state.pendingSpawns = wave.enemies.map((e) => {
    const pos = findSafeSpawnTile(state, e.x, e.y, reserved);
    reserved.add(posKey(pos.x, pos.y));
    return { x: pos.x, y: pos.y, enemyClass: e.enemyClass };
  });
}

export function spawnPendingWaveIfReady(state: BattleState): ActionEvent[] {
  const bp = SECTORS[state.sectorIndex]!;
  const events: ActionEvent[] = [];
  if (state.pendingSpawns.length === 0) {
    queueNextWaveTelegraphs(state);
    return events;
  }

  const remaining: PendingSpawn[] = [];
  let spawnedAny = false;
  let blockedAny = false;

  for (const sp of state.pendingSpawns) {
    const tile = state.grid[sp.y]?.[sp.x];
    if (!tile || tile.terrain === 'chasm') {
      // Floor collapsed underneath the rift: instant kill!
      state.stats.abyssDrops += 1;
      addScore(state, 35);
      events.push({ type: 'fall_ko', pos: { x: sp.x, y: sp.y }, text: 'RIFT LOST!', color: '#F7D89C' });
      continue;
    }

    const blocker = getUnitAt(state.units, sp.x, sp.y);
    if (blocker) {
      blockedAny = true;
      state.stats.chainReactions += 1;
      addScore(state, 20);
      applyDamageToUnit(state, blocker, 1, events, blocker.team === 'player' ? blocker : undefined, 'BLOCK');
      events.push({ type: 'spawn_block', pos: { x: sp.x, y: sp.y }, targetId: blocker.id, text: 'BLOCKED!', color: '#F7D89C' });
      remaining.push(sp);
      continue;
    }

    const def = ENEMY_DEFS[sp.enemyClass];
    state.units.push({
      id: nextUid('en'),
      team: 'enemy',
      name: def.name,
      enemyClass: sp.enemyClass,
      x: sp.x,
      y: sp.y,
      hp: def.maxHp,
      maxHp: def.maxHp,
      shield: 0,
      moveRange: def.moveRange,
      moved: false,
      acted: false,
      facing: { x: 0, y: 1 },
      isBoss: def.isBoss,
      spawnedThisTurn: true,
    });
    spawnedAny = true;
    events.push({ type: 'bloom', pos: { x: sp.x, y: sp.y }, text: 'EMERGE!' });
  }

  state.pendingSpawns = remaining;
  if (remaining.length === 0 && state.waveIndex + 1 < bp.waves.length) {
    state.waveIndex += 1;
  }
  if (spawnedAny && blockedAny) {
    state.bannerText = 'Spawn Blocked · Foes Emerged';
  } else if (blockedAny) {
    state.bannerText = 'Spawn Blocked! (+20)';
  } else if (spawnedAny) {
    state.bannerText = 'Reinforcements Emerged';
  }
  return events;
}

export function startNextPlayerTurn(state: BattleState): ActionEvent[] {
  const events: ActionEvent[] = [];
  state.turn += 1;
  state.stats.totalTurns += 1;
  state.overclockUsedThisTurn = false;
  state.briarSeedUsedThisTurn = false;
  state.undoStack = [];

  // Tile hazard ticks (Fire burns, Bloom heals!)
  for (const u of state.units) {
    if (u.hp <= 0) continue;
    const tile = state.grid[u.y]?.[u.x];
    if (tile && tile.hazard === 'fire') {
      applyDamageToUnit(state, u, 1, events, undefined, 'BURN');
    } else if (tile && tile.hazard === 'bloom' && u.team === 'player' && u.hp < u.maxHp) {
      u.hp = Math.min(u.maxHp, u.hp + 1);
      events.push({ type: 'heal', pos: { x: u.x, y: u.y }, targetId: u.id, amount: 1, text: '+1' });
    }
  }

  // Refresh heroes
  const galeBonus = hasRelic(state, 'gale_feather') ? 1 : 0;
  for (const u of state.units) {
    if (u.team !== 'player' || u.hp <= 0) continue;
    const def = HERO_DEFS[u.heroClass!];
    const tile = state.grid[u.y]?.[u.x];
    const verdantBonus =
      state.synergies.livingSoil && tile && (tile.terrain === 'forest' || tile.hazard === 'bloom') ? 1 : 0;
    u.moveRange = def.moveRange + galeBonus + verdantBonus;
    u.moved = false;
    u.acted = false;
  }

  // Refresh dead units array clean
  state.units = state.units.filter((u) => u.hp > 0);

  if (checkPostActionOutcome(state)) return events;

  events.push(...spawnPendingWaveIfReady(state));
  events.push(...moveEnemiesBeforePlanning(state));
  planEnemyIntents(state);

  state.turnStartSnapshot = createSnapshot(state);
  const firstHero = state.units.find((u) => u.team === 'player' && u.hp > 0);
  state.selectedUnitId = firstHero?.id ?? null;
  state.actionMode = 'move';
  return events;
}

export function rollRewardChoices(existing: RelicId[]): RelicId[] {
  const pool = ALL_RELIC_IDS.filter((id) => !existing.includes(id));
  // Deterministic-ish shuffle
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = pool[i]!;
    pool[i] = pool[j]!;
    pool[j] = tmp;
  }
  return pool.slice(0, 3);
}

export function checkPostActionOutcome(state: BattleState): boolean {
  const alivePlayers = state.units.filter((u) => u.team === 'player' && u.hp > 0);
  const aliveEnemies = state.units.filter((u) => u.team === 'enemy' && u.hp > 0);

  if (state.heartstoneHp <= 0 || alivePlayers.length === 0) {
    state.phase = 'defeat';
    saveBestScore(state.stats.score);
    state.stats.bestScore = Math.max(state.stats.bestScore, loadBestScore());
    return true;
  }

  const bp = SECTORS[state.sectorIndex]!;
  const allWavesSpawned = state.waveIndex + 1 >= bp.waves.length;

  if (aliveEnemies.length === 0 && allWavesSpawned) {
    state.stats.sectorsCleared = state.sectorIndex + 1;
    addScore(state, 100 + state.heartstoneHp * 20);
    if (state.sectorIndex + 1 >= SECTORS.length) {
      state.phase = 'victory';
      saveBestScore(state.stats.score);
      state.stats.bestScore = Math.max(state.stats.bestScore, loadBestScore());
    } else {
      state.phase = 'reward';
      state.rewardChoices = rollRewardChoices(state.relics);
      state.bannerText = `${bp.name} Cleared`;
    }
    return true;
  }
  return false;
}

export function claimRewardAndAdvance(state: BattleState, relicId: RelicId | null): BattleState {
  const nextRelics = relicId && !state.relics.includes(relicId) ? [...state.relics, relicId] : [...state.relics];
  let nextMaxHp = state.heartstoneMaxHp;
  let nextHp = Math.min(nextMaxHp, state.heartstoneHp + (relicId ? 0 : 2));
  if (relicId === 'sun_prism') {
    nextMaxHp += 2;
    nextHp = Math.min(nextMaxHp, nextHp + 2);
  }
  return createSectorState(
    state.sectorIndex + 1,
    state.squadClasses,
    nextRelics,
    nextHp,
    nextMaxHp,
    state.synergies,
    state.stats,
    'playing'
  );
}
