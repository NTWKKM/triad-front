import {
  BattleState,
  STATUS_FROZEN,
  STATUS_SUBMERGED,
  STATUS_WEBBED,
  TileState,
  UnitState,
  Vec2i,
  WeaponDef,
} from './types';
import { WEAPONS, aggregateRemnantEffects } from '../data/content';

export const ORTHO_DIRS: readonly Vec2i[] = [
  { x: 0, y: -1 },
  { x: 1, y: 0 },
  { x: 0, y: 1 },
  { x: -1, y: 0 },
];

export function inBounds(pos: Vec2i, size = 8): boolean {
  return pos.x >= 0 && pos.x < size && pos.y >= 0 && pos.y < size;
}

export function tileIndex(pos: Vec2i, size = 8): number {
  return pos.y * size + pos.x;
}

export function getTile(state: BattleState, pos: Vec2i): TileState | null {
  if (!inBounds(pos, state.gridSize)) return null;
  return state.tiles[tileIndex(pos, state.gridSize)] ?? null;
}

export function getUnitAt(state: BattleState, pos: Vec2i): UnitState | null {
  const ids = Object.keys(state.units)
    .map(Number)
    .sort((a, b) => a - b);
  for (const id of ids) {
    const u = state.units[id];
    if (u && u.hp > 0 && u.pos.x === pos.x && u.pos.y === pos.y) {
      return u;
    }
  }
  return null;
}

export function manhattan(a: Vec2i, b: Vec2i): number {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
}

export function stepDir(from: Vec2i, to: Vec2i): Vec2i {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (Math.abs(dx) >= Math.abs(dy)) {
    return { x: dx === 0 ? 0 : dx > 0 ? 1 : -1, y: 0 };
  }
  return { x: 0, y: dy === 0 ? 0 : dy > 0 ? 1 : -1 };
}

export function isImpassableTerrain(tile: TileState): boolean {
  return (
    tile.structureHp > 0 ||
    tile.terrain === 'MOUNTAIN' ||
    tile.terrain === 'CRACKED_MOUNTAIN'
  );
}

export function canUnitStandOn(tile: TileState, unit: UnitState): boolean {
  if (isImpassableTerrain(tile)) return false;
  if (tile.terrain === 'CHASM' && !unit.flying) return false;
  if (tile.terrain === 'WATER' && !unit.flying && !unit.massive) return false;
  return true;
}

export function canUnitTraverse(state: BattleState, tile: TileState, unit: UnitState): boolean {
  if (unit.flying) return true;
  if (!canUnitStandOn(tile, unit)) return false;
  const occ = getUnitAt(state, { x: tile.x, y: tile.y });
  if (occ && occ.team !== unit.team) return false; // cannot walk through enemies
  return true;
}

/**
 * BFS legal movement tiles for a unit (deterministic ordered output).
 */
export function getLegalMoveTiles(state: BattleState, unitId: number): Vec2i[] {
  const unit = state.units[unitId];
  if (!unit || unit.hp <= 0) return [];
  if (unit.team === 'PLAYER' && (unit.moved || (unit.acted && !unit.bonusMoveAvailable))) return [];
  if ((unit.statuses & STATUS_FROZEN) !== 0) return [];
  if ((unit.statuses & STATUS_WEBBED) !== 0) return [];

  const remAgg =
    unit.team === 'PLAYER' && state.activeRemnants?.length
      ? aggregateRemnantEffects(state.activeRemnants)
      : null;
  const turn1Bonus = state.turnNumber === 1 && remAgg ? remAgg.turn1MoveBonus : 0;
  const effectiveMoveRange = unit.moveRange + turn1Bonus;

  const visited = new Set<number>();
  const queue: Array<{ pos: Vec2i; dist: number }> = [{ pos: unit.pos, dist: 0 }];
  visited.add(tileIndex(unit.pos, state.gridSize));
  const result: Vec2i[] = [];

  while (queue.length > 0) {
    const cur = queue.shift()!;
    if (cur.dist > 0) {
      const tile = getTile(state, cur.pos)!;
      const occ = getUnitAt(state, cur.pos);
      if (!occ && canUnitStandOn(tile, unit)) {
        result.push(cur.pos);
      }
    }
    if (cur.dist >= effectiveMoveRange) continue;
    for (const d of ORTHO_DIRS) {
      const next = { x: cur.pos.x + d.x, y: cur.pos.y + d.y };
      if (!inBounds(next, state.gridSize)) continue;
      const idx = tileIndex(next, state.gridSize);
      if (visited.has(idx)) continue;
      const tile = getTile(state, next)!;
      if (!canUnitTraverse(state, tile, unit)) continue;
      visited.add(idx);
      queue.push({ pos: next, dist: cur.dist + 1 });
    }
  }

  result.sort((a, b) => (a.y !== b.y ? a.y - b.y : a.x - b.x));
  return result;
}

/**
 * Valid Turn 0 Deployment tiles for repositioning squad units before locking Turn 1.
 * Allows any safe, passable ground tile in the player half (y >= 4) without structures/hazards/enemies.
 * Also includes tiles occupied by allied player units so clicking an ally swaps positions seamlessly.
 */
export function getLegalDeployTiles(state: BattleState, unitId: number): Vec2i[] {
  const unit = state.units[unitId];
  if (!unit || unit.team !== 'PLAYER' || unit.hp <= 0) return [];
  const res: Vec2i[] = [];
  for (let y = 4; y < state.gridSize; y++) {
    for (let x = 0; x < state.gridSize; x++) {
      const tile = getTile(state, { x, y });
      if (!tile) continue;
      if (tile.terrain !== 'GROUND' && tile.terrain !== 'RUBBLE') continue;
      if (tile.structureHp > 0 || tile.hazard !== 'NONE' || tile.spawnMarker) continue;
      const occ = getUnitAt(state, { x, y });
      if (occ && occ.team === 'ENEMY') continue;
      if (occ && occ.id === unit.id) continue;
      res.push({ x, y });
    }
  }
  return res;
}

export function getEnemyEffectiveDamage(
  state: BattleState,
  enemy: UnitState,
  baseDamage: number
): number {
  if (baseDamage <= 0) return 0;
  return (
    baseDamage +
    (enemy.isAlpha ? 1 : 0) +
    (state.enemyDmgBonus ?? 0) +
    (enemy.enrageBonus ?? 0)
  );
}

/**
 * Cast a straight orthogonal ray from `origin` in `dir`, returning first blocking tile (unit/structure/mountain)
 * or the farthest tile within `maxRange`.
 */
export function traceLineImpact(
  state: BattleState,
  origin: Vec2i,
  dir: Vec2i,
  maxRange: number
): Vec2i | null {
  if (dir.x === 0 && dir.y === 0) return null;
  let lastValid: Vec2i | null = null;
  for (let step = 1; step <= maxRange; step++) {
    const p = { x: origin.x + dir.x * step, y: origin.y + dir.y * step };
    if (!inBounds(p, state.gridSize)) break;
    lastValid = p;
    const tile = getTile(state, p)!;
    const occ = getUnitAt(state, p);
    if (occ || isImpassableTerrain(tile)) {
      return p;
    }
  }
  return lastValid;
}

export function canUnitUseWeapon(state: BattleState, unit: UnitState): boolean {
  if (unit.hp <= 0) return false;
  if (unit.team === 'PLAYER' && unit.acted) return false;
  if ((unit.statuses & STATUS_FROZEN) !== 0) return false;
  if ((unit.statuses & STATUS_SUBMERGED) !== 0) return false;
  const tile = getTile(state, unit.pos);
  if (tile && tile.hazard === 'SMOKE') return false;
  return true;
}

export function getLegalWeaponTargets(
  state: BattleState,
  unitId: number,
  weaponIndex: number
): Vec2i[] {
  const unit = state.units[unitId];
  if (!unit || !canUnitUseWeapon(state, unit)) return [];
  const slot = unit.weapons[weaponIndex];
  if (!slot) return [];
  const weapon = WEAPONS[slot.weaponId];
  if (!weapon) return [];

  const targets: Vec2i[] = [];

  if (weapon.delivery === 'SELF_NOVA') {
    targets.push({ ...unit.pos });
    return targets;
  }

  if (weapon.delivery === 'MELEE') {
    for (const d of ORTHO_DIRS) {
      const p = { x: unit.pos.x + d.x, y: unit.pos.y + d.y };
      if (inBounds(p, state.gridSize)) targets.push(p);
    }
    return targets;
  }

  if (weapon.delivery === 'LINE') {
    for (const d of ORTHO_DIRS) {
      for (let step = weapon.minRange; step <= weapon.maxRange; step++) {
        const p = { x: unit.pos.x + d.x * step, y: unit.pos.y + d.y * step };
        if (!inBounds(p, state.gridSize)) break;
        targets.push(p);
        const tile = getTile(state, p)!;
        const occ = getUnitAt(state, p);
        if (weapon.requiresLineOfSight && (occ || isImpassableTerrain(tile))) {
          break;
        }
      }
    }
    return targets;
  }

  if (weapon.delivery === 'ARTILLERY') {
    for (const d of ORTHO_DIRS) {
      for (let step = weapon.minRange; step <= weapon.maxRange; step++) {
        const p = { x: unit.pos.x + d.x * step, y: unit.pos.y + d.y * step };
        if (!inBounds(p, state.gridSize)) break;
        targets.push(p);
      }
    }
    return targets;
  }

  if (weapon.delivery === 'SWAP') {
    // E8: Swap with any living unit within orthogonal or Manhattan range (cannot swap structure/mountain)
    for (let y = 0; y < state.gridSize; y++) {
      for (let x = 0; x < state.gridSize; x++) {
        const p = { x, y };
        const dist = manhattan(unit.pos, p);
        if (dist < weapon.minRange || dist > weapon.maxRange) continue;
        const occ = getUnitAt(state, p);
        if (occ && occ.id !== unit.id) {
          targets.push(p);
        }
      }
    }
    return targets;
  }

  return targets;
}

/**
 * Given an enemy's current position and relative intent, resolves the exact impact tile(s).
 * Implements E11 (displaced enemies keep relative direction/offset).
 */
export function resolveEnemyIntentImpact(
  state: BattleState,
  enemy: UnitState
): { impact: Vec2i | null; affected: Vec2i[]; weapon: WeaponDef | null } {
  if (!enemy.intent) return { impact: null, affected: [], weapon: null };
  const weapon = WEAPONS[enemy.intent.weaponId] ?? null;
  if (!weapon) return { impact: null, affected: [], weapon: null };
  if ((enemy.statuses & STATUS_FROZEN) !== 0) return { impact: null, affected: [], weapon };
  const myTile = getTile(state, enemy.pos);
  if (myTile && myTile.hazard === 'SMOKE') return { impact: null, affected: [], weapon };

  let impact: Vec2i | null = null;
  if (weapon.delivery === 'LINE') {
    impact = traceLineImpact(state, enemy.pos, enemy.intent.dir, weapon.maxRange);
  } else {
    const absTarget = {
      x: enemy.pos.x + enemy.intent.relativeTarget.x,
      y: enemy.pos.y + enemy.intent.relativeTarget.y,
    };
    if (inBounds(absTarget, state.gridSize)) {
      impact = absTarget;
    }
  }

  if (!impact) return { impact: null, affected: [], weapon };
  const affected: Vec2i[] = [impact];
  if (weapon.aoeDamageNeighbors || weapon.aoePushOutward) {
    for (const d of ORTHO_DIRS) {
      const n = { x: impact.x + d.x, y: impact.y + d.y };
      if (inBounds(n, state.gridSize)) affected.push(n);
    }
  }
  return { impact, affected, weapon };
}
