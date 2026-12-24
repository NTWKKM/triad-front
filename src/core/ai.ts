import {
  BattleState,
  EnemyIntent,
  STATUS_FROZEN,
  STATUS_WEBBED,
  UnitState,
  Vec2i,
} from './types';
import {
  getLegalMoveTiles,
  getTile,
  getUnitAt,
  inBounds,
  isImpassableTerrain,
  manhattan,
  ORTHO_DIRS,
  stepDir,
  traceLineImpact,
} from './geometry';
import { WEAPONS } from '../data/content';

import { getEnemyEffectiveDamage } from './geometry';

export interface AiChoice {
  dest: Vec2i;
  intent: EnemyIntent | null;
  score: number;
}

export interface AiCoordinationContext {
  /** Cumulative damage already pledged to each structure key ("x,y") by earlier enemies this turn */
  reservedStructureDmg: Map<string, number>;
  /** Tiles that earlier enemies are aiming to hit or where environmental hazards will strike */
  dangerTiles: Set<string>;
}

/**
 * Deterministic Coordinated Enemy AI Scorer.
 * Evaluates all reachable tiles + legal attack targets with pure integer scoring,
 * coordinating across enemies so they spread across structures, avoid friendly fire,
 * dodge telegraphed hazards/ally aim lines, and account for Enrage/Alpha damage.
 * Tie-breaking: score desc -> targetY asc -> targetX asc -> destY asc -> destX asc.
 */
export function chooseEnemyMoveAndIntent(
  state: BattleState,
  enemyId: number,
  coord?: AiCoordinationContext
): AiChoice {
  const enemy = state.units[enemyId];
  if (!enemy || enemy.hp <= 0) {
    return { dest: { x: 0, y: 0 }, intent: null, score: -99999 };
  }

  const slot = enemy.weapons[0];
  const weapon = slot ? WEAPONS[slot.weaponId] : undefined;

  // Candidate destinations: staying in place + all legal move tiles
  const dests: Vec2i[] = [{ ...enemy.pos }];
  if ((enemy.statuses & (STATUS_FROZEN | STATUS_WEBBED)) === 0) {
    dests.push(...getLegalMoveTiles(state, enemyId));
  }

  // Sort candidate destinations deterministically
  dests.sort((a, b) => (a.y !== b.y ? a.y - b.y : a.x - b.x));

  // If frozen, cannot act or move
  if ((enemy.statuses & STATUS_FROZEN) !== 0 || !weapon) {
    return { dest: { ...enemy.pos }, intent: null, score: 0 };
  }

  const effectiveDmg = getEnemyEffectiveDamage(state, enemy, weapon.damage);
  const envTelegraphKeys = new Set(state.envTelegraphs.map((e) => `${e.pos.x},${e.pos.y}`));

  // Gather player & structure positions for approach heuristic
  const threatAnchors: Vec2i[] = [];
  for (const t of state.tiles) {
    if (t.structureHp > 0) threatAnchors.push({ x: t.x, y: t.y });
  }
  const unitIds = Object.keys(state.units).map(Number).sort((a, b) => a - b);
  for (const uid of unitIds) {
    const u = state.units[uid];
    if (u && u.hp > 0 && u.team === 'PLAYER') {
      threatAnchors.push(u.pos);
    }
  }

  let best: {
    score: number;
    dest: Vec2i;
    target: Vec2i | null;
    intent: EnemyIntent | null;
  } | null = null;

  const isBetter = (
    candScore: number,
    candTarget: Vec2i | null,
    candDest: Vec2i
  ): boolean => {
    if (!best) return true;
    if (candScore !== best.score) return candScore > best.score;
    const tyA = candTarget ? candTarget.y : 99;
    const tyB = best.target ? best.target.y : 99;
    if (tyA !== tyB) return tyA < tyB;
    const txA = candTarget ? candTarget.x : 99;
    const txB = best.target ? best.target.x : 99;
    if (txA !== txB) return txA < txB;
    if (candDest.y !== best.dest.y) return candDest.y < best.dest.y;
    return candDest.x < best.dest.x;
  };

  for (const dest of dests) {
    const destTile = getTile(state, dest);
    if (!destTile) continue;

    // Base tile safety penalty
    let baseScore = 0;
    const destKey = `${dest.x},${dest.y}`;
    if (destTile.hazard === 'FIRE') baseScore -= 30;
    if (destTile.hazard === 'ACID') baseScore -= 35;
    if (destTile.hazard === 'MINE') baseScore -= 55;
    if (destTile.hazard === 'SMOKE') baseScore -= 45;
    if (destTile.spawnMarker) baseScore -= 25;
    if (envTelegraphKeys.has(destKey)) baseScore -= 40;
    if (coord?.dangerTiles.has(destKey)) baseScore -= 48;

    // Distance to nearest structure/player
    let minAnchorDist = 20;
    for (const anchor of threatAnchors) {
      const d = manhattan(dest, anchor);
      if (d < minAnchorDist) minAnchorDist = d;
    }
    const approachBonus = Math.max(0, 14 - minAnchorDist);

    // If standing in smoke, can only move without declaring an attack
    if (destTile.hazard === 'SMOKE') {
      const s = baseScore + approachBonus;
      if (isBetter(s, null, dest)) {
        best = { score: s, dest, target: null, intent: null };
      }
      continue;
    }

    // Collect legal targets from `dest`
    const targets: Vec2i[] = [];
    if (weapon.delivery === 'MELEE') {
      for (const d of ORTHO_DIRS) {
        const p = { x: dest.x + d.x, y: dest.y + d.y };
        if (inBounds(p, state.gridSize)) targets.push(p);
      }
    } else if (weapon.delivery === 'LINE') {
      for (const d of ORTHO_DIRS) {
        const impact = traceLineImpactExcluding(state, dest, d, weapon.maxRange, enemyId);
        if (impact) targets.push(impact);
      }
    } else if (weapon.delivery === 'ARTILLERY') {
      for (const d of ORTHO_DIRS) {
        for (let step = weapon.minRange; step <= weapon.maxRange; step++) {
          const p = { x: dest.x + d.x * step, y: dest.y + d.y * step };
          if (!inBounds(p, state.gridSize)) break;
          targets.push(p);
        }
      }
    }

    let foundValuableTarget = false;
    for (const target of targets) {
      const targetTile = getTile(state, target);
      if (!targetTile) continue;
      let attackScore = 0;

      const scoreTileHit = (p: Vec2i, weight: number): number => {
        const t = getTile(state, p);
        if (!t) return 0;
        let sc = 0;
        if (t.structureHp > 0) {
          const key = `${p.x},${p.y}`;
          const reserved = coord?.reservedStructureDmg.get(key) ?? 0;
          const shieldPad = t.structureShield ? 1 : 0;
          const remainingEffectiveHp = t.structureHp + shieldPad - reserved;
          if (remainingEffectiveHp <= 0) {
            // Already doomed by an earlier enemy — strongly prefer spreading pressure to another target
            sc += Math.round(18 * weight);
          } else {
            sc += Math.round((t.structureShield ? 78 : 95) * weight);
          }
        }
        const occ = getUnitAt(state, p);
        if (occ && occ.id !== enemyId) {
          if (occ.team === 'PLAYER') {
            sc += Math.round(82 * weight);
            if (weapon.applyStatus === 'WEB') sc += 24;
            if (occ.hp <= effectiveDmg && !occ.shield) sc += 26;
          } else {
            // Strongly avoid hitting fellow enemies
            sc -= Math.round(90 * weight);
          }
        }
        return sc;
      };

      attackScore += scoreTileHit(target, 1);
      if (weapon.aoeDamageNeighbors) {
        for (const d of ORTHO_DIRS) {
          const n = { x: target.x + d.x, y: target.y + d.y };
          if (inBounds(n, state.gridSize)) {
            attackScore += scoreTileHit(n, 0.45);
          }
        }
      }

      if (attackScore <= 0) continue;
      foundValuableTarget = true;

      const totalScore = baseScore + attackScore + approachBonus;
      const dir = stepDir(dest, target);
      const occ = getUnitAt(state, target);
      const intent: EnemyIntent = {
        weaponId: weapon.id,
        relativeTarget: { x: target.x - dest.x, y: target.y - dest.y },
        dir,
        webbedTargetId:
          weapon.applyStatus === 'WEB' && occ && occ.team === 'PLAYER' ? occ.id : undefined,
      };

      if (isBetter(totalScore, target, dest)) {
        best = { score: totalScore, dest, target, intent };
      }
    }

    // Fallback: move closer even if no valid target in range
    if (!foundValuableTarget) {
      const moveOnlyScore = baseScore + approachBonus - 10;
      if (isBetter(moveOnlyScore, null, dest)) {
        best = { score: moveOnlyScore, dest, target: null, intent: null };
      }
    }
  }

  if (!best) {
    return { dest: { ...enemy.pos }, intent: null, score: 0 };
  }

  return {
    dest: best.dest,
    intent: best.intent,
    score: best.score,
  };
}

function traceLineImpactExcluding(
  state: BattleState,
  origin: Vec2i,
  dir: Vec2i,
  maxRange: number,
  excludeUnitId: number
): Vec2i | null {
  let lastValid: Vec2i | null = null;
  for (let step = 1; step <= maxRange; step++) {
    const p = { x: origin.x + dir.x * step, y: origin.y + dir.y * step };
    if (!inBounds(p, state.gridSize)) break;
    lastValid = p;
    const tile = getTile(state, p)!;
    const occ = getUnitAt(state, p);
    if ((occ && occ.id !== excludeUnitId) || isImpassableTerrain(tile)) {
      return p;
    }
  }
  return lastValid;
}
