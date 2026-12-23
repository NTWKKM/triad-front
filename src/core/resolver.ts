import {
  BattleState,
  GameCommand,
  GameEvent,
  HazardType,
  ResolveResult,
  STATUS_ACID,
  STATUS_FIRE,
  STATUS_FROZEN,
  STATUS_SUBMERGED,
  STATUS_WEBBED,
  UnitState,
  Vec2i,
  WeaponDef,
  WeaponSlot,
} from './types';
import {
  canUnitUseWeapon,
  getLegalMoveTiles,
  getLegalWeaponTargets,
  getTile,
  getUnitAt,
  inBounds,
  isImpassableTerrain,
  manhattan,
  ORTHO_DIRS,
  resolveEnemyIntentImpact,
  stepDir,
  traceLineImpact,
} from './geometry';
import { ANCIENT_REMNANTS, ENEMY_DEFS, WEAPONS, aggregateRemnantEffects } from '../data/content';
import { SeededRng } from './rng';
import { chooseEnemyMoveAndIntent } from './ai';

export function cloneBattleState(state: BattleState): BattleState {
  return JSON.parse(JSON.stringify(state)) as BattleState;
}

/**
 * Guaranteed single-source-of-truth preview: invokes the exact same resolver on a deep clone.
 */
export function previewCommand(state: BattleState, cmd: GameCommand): ResolveResult {
  return applyCommand(state, cmd);
}

/**
 * Pure deterministic transition: (BattleState, GameCommand) -> { state, events, ok }.
 * Never mutates the input state. Implements all M0 rules & edge cases E1..E16 + 3-Theme mechanics.
 */
export function applyCommand(inputState: BattleState, cmd: GameCommand): ResolveResult {
  const state = cloneBattleState(inputState);
  const events: GameEvent[] = [];

  if (state.phase === 'BATTLE_WON' || state.phase === 'BATTLE_LOST') {
    return { state, events, ok: false, error: 'Battle already finished' };
  }

  if (cmd.type === 'UNDO_MOVE') {
    if (state.phase !== 'PLAYER_TURN' || state.undoMoveStack.length === 0) {
      return { state, events, ok: false, error: 'Nothing to undo' };
    }
    const rec = state.undoMoveStack.pop()!;
    const restored = JSON.parse(rec.snapshotJson) as BattleState;
    events.push({ type: 'UNDO_APPLIED' });
    return { state: restored, events, ok: true };
  }

  if (cmd.type === 'RESET_TURN') {
    if (
      state.phase !== 'PLAYER_TURN' ||
      state.difficulty === 'IRONMAN' ||
      state.resetTurnUsed ||
      !state.turnStartSnapshotJson
    ) {
      return { state, events, ok: false, error: 'Reset turn unavailable' };
    }
    const restored = JSON.parse(state.turnStartSnapshotJson) as BattleState;
    restored.resetTurnUsed = true;
    restored.turnStartSnapshotJson = state.turnStartSnapshotJson;
    restored.undoMoveStack = [];
    events.push({ type: 'TURN_RESET' });
    return { state: restored, events, ok: true };
  }

  if (state.phase !== 'PLAYER_TURN') {
    return { state, events, ok: false, error: 'Not player turn' };
  }

  const ctx: ResolutionContext = {
    state,
    events,
    deathQueue: [],
    deathProcessed: new Set<number>(),
    activeAttackerId: null,
  };

  if (cmd.type === 'MOVE') {
    const unit = state.units[cmd.unitId];
    if (!unit || unit.team !== 'PLAYER' || unit.hp <= 0) {
      return { state: inputState, events: [], ok: false, error: 'Invalid unit' };
    }
    const legal = getLegalMoveTiles(state, cmd.unitId);
    const isLegal = legal.some((p) => p.x === cmd.to.x && p.y === cmd.to.y);
    if (!isLegal) {
      return { state: inputState, events: [], ok: false, error: 'Illegal move tile' };
    }

    const snapshotJson = JSON.stringify(state);
    state.undoMoveStack.push({ unitId: unit.id, snapshotJson });

    const from = { ...unit.pos };
    unit.pos = { ...cmd.to };
    unit.moved = true;
    events.push({ type: 'MOVED', unitId: unit.id, from, to: { ...cmd.to } });

    applyTileEntryEffects(ctx, unit);
    drainDeathQueue(ctx);
    updateBonusObjectiveProgress(state);
    checkImmediateWinLoss(ctx);
    return { state, events, ok: true };
  }

  if (cmd.type === 'REPAIR') {
    const unit = state.units[cmd.unitId];
    if (!unit || unit.team !== 'PLAYER' || unit.hp <= 0 || unit.acted) {
      return { state: inputState, events: [], ok: false, error: 'Cannot repair' };
    }
    if ((unit.statuses & STATUS_FROZEN) !== 0) {
      return { state: inputState, events: [], ok: false, error: 'Frozen units cannot repair' };
    }

    state.undoMoveStack = [];
    const remAgg = aggregateRemnantEffects(state.activeRemnants ?? []);
    const beforeHp = unit.hp;
    unit.hp = Math.min(unit.maxHp, unit.hp + 1 + remAgg.repairHealBonus);
    unit.statuses &= ~(STATUS_FIRE | STATUS_ACID | STATUS_WEBBED);
    unit.webbedByEnemyId = null;
    unit.acted = true;
    events.push({ type: 'REPAIRED', unitId: unit.id, healAmount: unit.hp - beforeHp });
    if (remAgg.repairGrantsShield) {
      unit.shield = true;
      events.push({ type: 'STATUS_APPLIED', unitId: unit.id, status: 'SHIELD' });
    }
    updateBonusObjectiveProgress(state);
    checkImmediateWinLoss(ctx);
    return { state, events, ok: true };
  }

  if (cmd.type === 'USE_WEAPON') {
    const unit = state.units[cmd.unitId];
    if (!unit || unit.team !== 'PLAYER' || !canUnitUseWeapon(state, unit)) {
      return { state: inputState, events: [], ok: false, error: 'Cannot use weapon' };
    }
    const slot = unit.weapons[cmd.weaponIndex];
    if (!slot) {
      return { state: inputState, events: [], ok: false, error: 'Invalid weapon slot' };
    }
    const legal = getLegalWeaponTargets(state, cmd.unitId, cmd.weaponIndex);
    const isLegal = legal.some((p) => p.x === cmd.target.x && p.y === cmd.target.y);
    if (!isLegal) {
      return { state: inputState, events: [], ok: false, error: 'Illegal weapon target' };
    }

    state.undoMoveStack = [];
    unit.acted = true;
    ctx.activeAttackerId = unit.id;

    resolveWeaponExecution(ctx, unit, slot, cmd.target);
    drainDeathQueue(ctx);
    cleanupBrokenWebs(ctx);
    updateBonusObjectiveProgress(state);
    checkImmediateWinLoss(ctx);
    return { state, events, ok: true };
  }

  if (cmd.type === 'END_TURN') {
    state.undoMoveStack = [];
    runEndOfPlayerTurnSequence(ctx);
    updateBonusObjectiveProgress(state);
    return { state, events, ok: true };
  }

  return { state: inputState, events: [], ok: false, error: 'Unknown command' };
}

interface ResolutionContext {
  state: BattleState;
  events: GameEvent[];
  deathQueue: number[];
  deathProcessed: Set<number>;
  activeAttackerId: number | null;
}

function getSortedLivingUnitIds(state: BattleState): number[] {
  return Object.keys(state.units)
    .map(Number)
    .filter((id) => state.units[id] && state.units[id].hp > 0)
    .sort((a, b) => a - b);
}

function updateBonusObjectiveProgress(state: BattleState): void {
  const obj = state.bonusObjective;
  if (!obj) return;
  if (obj.kind === 'NO_GRID_DAMAGE') {
    if (state.damageToIntegrity > 0) {
      obj.failed = true;
      obj.completed = false;
    } else if (state.phase === 'BATTLE_WON') {
      obj.completed = true;
    }
  } else if (obj.kind === 'NO_UNIT_LOST') {
    if (state.playerUnitsDisabled > 0) {
      obj.failed = true;
      obj.completed = false;
    } else if (state.phase === 'BATTLE_WON') {
      obj.completed = true;
    }
  } else if (obj.kind === 'KILL_FOUR') {
    if (state.enemiesKilled >= obj.targetCount) {
      obj.completed = true;
    }
  } else if (obj.kind === 'ENV_KILL') {
    if (state.envKills >= obj.targetCount) {
      obj.completed = true;
    }
  }
}

/**
 * E12: Damage modifier order per hit:
 * 1) SHIELD -> 0 dmg, strip shield (blocks hit status, still allows push)
 * 2) FROZEN -> 0 dmg, thaw frozen
 * 3) ACID -> raw * 2 (ignores armor)
 * 4) ARMOR -> max(1, raw - 1) EXCEPT FIRE and BUMP/SPAWN
 * 5) Subtract HP -> <= 0 enqueue death
 */
function dealUnitDamage(
  ctx: ResolutionContext,
  unit: UnitState,
  rawDamage: number,
  source: 'WEAPON' | 'BUMP' | 'FIRE' | 'MINE' | 'EXPLOSION' | 'ENV' | 'SPAWN'
): { hitLanded: boolean; killed: boolean; appliedAmount: number } {
  if (unit.hp <= 0 || rawDamage <= 0) {
    return { hitLanded: false, killed: false, appliedAmount: 0 };
  }

  if (unit.shield) {
    unit.shield = false;
    ctx.events.push({
      type: 'DAMAGED',
      unitId: unit.id,
      amount: 0,
      source,
      blockedBy: 'SHIELD',
    });
    return { hitLanded: false, killed: false, appliedAmount: 0 };
  }

  if ((unit.statuses & STATUS_FROZEN) !== 0) {
    unit.statuses &= ~STATUS_FROZEN;
    ctx.events.push({
      type: 'DAMAGED',
      unitId: unit.id,
      amount: 0,
      source,
      blockedBy: 'FROZEN',
    });
    return { hitLanded: false, killed: false, appliedAmount: 0 };
  }

  let dmg = rawDamage;
  if ((unit.statuses & STATUS_ACID) !== 0) {
    dmg = rawDamage * 2;
  } else if (unit.armor && source !== 'FIRE' && source !== 'BUMP' && source !== 'SPAWN') {
    dmg = Math.max(1, rawDamage - 1);
  }

  unit.hp = Math.max(0, unit.hp - dmg);
  ctx.events.push({
    type: 'DAMAGED',
    unitId: unit.id,
    amount: dmg,
    source,
  });

  if (unit.hp <= 0) {
    const isEnvKill = source === 'BUMP' || source === 'EXPLOSION' || source === 'ENV' || source === 'MINE';
    enqueueDeath(ctx, unit.id, 'HP', isEnvKill);
    return { hitLanded: true, killed: true, appliedAmount: dmg };
  }
  return { hitLanded: true, killed: false, appliedAmount: dmg };
}

function damageTerrainOrStructure(
  ctx: ResolutionContext,
  pos: Vec2i,
  amount: number
): void {
  const tile = getTile(ctx.state, pos);
  if (!tile || amount <= 0) return;

  if (tile.structureHp > 0) {
    if (tile.structureShield) {
      tile.structureShield = false;
      ctx.events.push({
        type: 'STRUCTURE_DAMAGED',
        pos: { ...pos },
        amount: 0,
        remainingIntegrity: ctx.state.integrity,
        blockedByShield: true,
      });
      return;
    }
    const lost = Math.min(amount, ctx.state.integrity);
    tile.structureHp = Math.max(0, tile.structureHp - amount);
    ctx.state.integrity = Math.max(0, ctx.state.integrity - amount);
    ctx.state.damageToIntegrity += lost;
    ctx.events.push({
      type: 'STRUCTURE_DAMAGED',
      pos: { ...pos },
      amount,
      remainingIntegrity: ctx.state.integrity,
    });
    if (tile.structureHp === 0) {
      tile.structureKind = 'NONE';
      tile.terrain = 'RUBBLE';
      ctx.events.push({
        type: 'TILE_CHANGED',
        pos: { ...pos },
        terrain: tile.terrain,
        hazard: tile.hazard,
      });
    }
    return;
  }

  // E2: Mountain -> Cracked Mountain -> Rubble
  if (tile.terrain === 'MOUNTAIN') {
    tile.terrain = amount >= 2 ? 'RUBBLE' : 'CRACKED_MOUNTAIN';
    ctx.events.push({
      type: 'TILE_CHANGED',
      pos: { ...pos },
      terrain: tile.terrain,
      hazard: tile.hazard,
    });
  } else if (tile.terrain === 'CRACKED_MOUNTAIN') {
    tile.terrain = 'RUBBLE';
    ctx.events.push({
      type: 'TILE_CHANGED',
      pos: { ...pos },
      terrain: tile.terrain,
      hazard: tile.hazard,
    });
  }
}

function enqueueDeath(
  ctx: ResolutionContext,
  unitId: number,
  reason: 'HP' | 'WATER' | 'CHASM',
  isEnvKill = false
): void {
  const unit = ctx.state.units[unitId];
  if (!unit) return;
  if (ctx.deathProcessed.has(unitId)) return;

  unit.hp = 0;
  unit.intent = null;

  for (const id of getSortedLivingUnitIds(ctx.state)) {
    const other = ctx.state.units[id];
    if (other && other.webbedByEnemyId === unitId) {
      other.webbedByEnemyId = null;
      other.statuses &= ~STATUS_WEBBED;
    }
  }

  ctx.events.push({
    type: 'UNIT_DIED',
    unitId,
    pos: { ...unit.pos },
    reason,
    team: unit.team,
  });

  if (unit.team === 'ENEMY') {
    const remAgg = aggregateRemnantEffects(ctx.state.activeRemnants ?? []);
    ctx.state.enemiesKilled += 1;
    if (reason === 'WATER' || reason === 'CHASM' || isEnvKill) {
      ctx.state.envKills += 1;
      const healsUsed = ctx.state.censerHealsUsed ?? (ctx.state.censerTriggered ? 1 : 0);
      if (remAgg.envKillHealIntegrity > 0 && healsUsed < remAgg.envKillHealIntegrity) {
        ctx.state.censerHealsUsed = healsUsed + 1;
        ctx.state.censerTriggered = true;
        if (ctx.state.integrity < ctx.state.maxIntegrity) {
          ctx.state.integrity += 1;
        }
      }
    }
    // Award Pilot XP & on-kill Remnant buffs to active attacking player drone
    if (ctx.activeAttackerId !== null) {
      const attacker = ctx.state.units[ctx.activeAttackerId];
      if (attacker && attacker.team === 'PLAYER') {
        attacker.xp += 1;
        if (attacker.hp > 0) {
          if (remAgg.killHealSelf > 0 && attacker.hp < attacker.maxHp) {
            const before = attacker.hp;
            attacker.hp = Math.min(attacker.maxHp, attacker.hp + remAgg.killHealSelf);
            ctx.events.push({
              type: 'REPAIRED',
              unitId: attacker.id,
              healAmount: attacker.hp - before,
            });
          }
          if (remAgg.killGrantShield && !attacker.shield) {
            attacker.shield = true;
            ctx.events.push({ type: 'STATUS_APPLIED', unitId: attacker.id, status: 'SHIELD' });
          }
        }
      }
    }
  } else {
    ctx.state.playerUnitsDisabled += 1;
  }

  // E5: Water/Chasm kills skip normal on_death explosion unless explodeOnAnyDeath (e.g. Boiler Bomb!)
  const triggersExplosion =
    reason === 'HP' ? unit.explodeOnDeath || unit.explodeOnAnyDeath : unit.explodeOnAnyDeath;

  if (triggersExplosion) {
    ctx.deathQueue.push(unitId);
  } else {
    ctx.deathProcessed.add(unitId);
  }
}

/**
 * E9: FIFO Death Queue ordered by entity_id asc per batch, with recursion guard.
 */
function drainDeathQueue(ctx: ResolutionContext): void {
  while (ctx.deathQueue.length > 0) {
    const batch = Array.from(new Set(ctx.deathQueue)).sort((a, b) => a - b);
    ctx.deathQueue = [];

    for (const deadId of batch) {
      if (ctx.deathProcessed.has(deadId)) continue;
      ctx.deathProcessed.add(deadId);
      const deadUnit = ctx.state.units[deadId];
      if (!deadUnit) continue;

      const neighbors: Vec2i[] = [];
      for (const d of ORTHO_DIRS) {
        const p = { x: deadUnit.pos.x + d.x, y: deadUnit.pos.y + d.y };
        if (inBounds(p, ctx.state.gridSize)) neighbors.push(p);
      }
      neighbors.sort((a, b) => (a.y !== b.y ? a.y - b.y : a.x - b.x));

      for (const p of neighbors) {
        const target = getUnitAt(ctx.state, p);
        if (target && target.hp > 0) {
          const res = dealUnitDamage(ctx, target, 2, 'EXPLOSION');
          if (!res.killed && target.hp > 0) {
            const pushDir = { x: p.x - deadUnit.pos.x, y: p.y - deadUnit.pos.y };
            applyDisplacement(ctx, target, pushDir, 1, false);
          }
        } else {
          damageTerrainOrStructure(ctx, p, 1);
        }
      }
    }
  }
}

function applyTileEntryEffects(ctx: ResolutionContext, unit: UnitState): void {
  if (unit.hp <= 0) return;
  const tile = getTile(ctx.state, unit.pos);
  if (!tile) return;

  if (tile.terrain !== 'WATER') {
    unit.statuses &= ~STATUS_SUBMERGED;
  }

  // Collect Ancient Remnant artifact tile when a player unit moves onto it (unlimited stacking!)
  if (unit.team === 'PLAYER' && tile.remnantId) {
    const picked = tile.remnantId;
    tile.remnantId = null;
    ctx.state.collectedRemnants.push(picked);
    ctx.state.activeRemnants.push(picked);

    const def = ANCIENT_REMNANTS[picked];
    if (def) {
      const eff = def.effects;
      if (eff.bumpBonusDmg) {
        ctx.state.bumpBonusDamage += eff.bumpBonusDmg;
      }
      if (eff.maxIntegrityBonus) {
        ctx.state.maxIntegrity += eff.maxIntegrityBonus;
        ctx.state.integrity += eff.maxIntegrityBonus;
      }
      for (const pid of getSortedLivingUnitIds(ctx.state)) {
        const pu = ctx.state.units[pid];
        if (!pu || pu.team !== 'PLAYER') continue;
        if (eff.maxHpBonus) {
          pu.maxHp += eff.maxHpBonus;
          pu.hp += eff.maxHpBonus;
        }
        if (eff.moveRangeBonus) {
          pu.moveRange += eff.moveRangeBonus;
        }
        if (eff.grantArmor) {
          pu.armor = true;
        }
        if (eff.grantFlying) {
          pu.flying = true;
        }
      }
      if (eff.startUnitShieldCount) {
        let granted = 0;
        for (const pid of getSortedLivingUnitIds(ctx.state)) {
          if (granted >= eff.startUnitShieldCount) break;
          const pu = ctx.state.units[pid];
          if (pu && pu.team === 'PLAYER' && !pu.shield) {
            pu.shield = true;
            granted++;
            ctx.events.push({ type: 'STATUS_APPLIED', unitId: pu.id, status: 'SHIELD' });
          }
        }
      }
    }

    ctx.events.push({
      type: 'REMNANT_COLLECTED',
      remnantId: picked,
      pos: { ...unit.pos },
      unitId: unit.id,
    });
  }

  if (tile.terrain === 'CHASM' && !unit.flying) {
    enqueueDeath(ctx, unit.id, 'CHASM', true);
    return;
  }
  if (tile.terrain === 'WATER' && !unit.flying) {
    if (!unit.massive) {
      enqueueDeath(ctx, unit.id, 'WATER', true);
      return;
    } else {
      unit.statuses |= STATUS_SUBMERGED;
      unit.statuses &= ~STATUS_FIRE;
      ctx.events.push({ type: 'STATUS_APPLIED', unitId: unit.id, status: 'SUBMERGED' });
    }
  }

  if (tile.hazard === 'FIRE') {
    unit.statuses |= STATUS_FIRE;
    unit.statuses &= ~STATUS_FROZEN;
    ctx.events.push({ type: 'STATUS_APPLIED', unitId: unit.id, status: 'FIRE' });
  } else if (tile.hazard === 'ACID') {
    unit.statuses |= STATUS_ACID;
    tile.hazard = 'NONE';
    ctx.events.push({ type: 'STATUS_APPLIED', unitId: unit.id, status: 'ACID' });
    ctx.events.push({
      type: 'TILE_CHANGED',
      pos: { ...unit.pos },
      terrain: tile.terrain,
      hazard: tile.hazard,
    });
  } else if (tile.hazard === 'SMOKE') {
    unit.statuses &= ~STATUS_FIRE;
    if (unit.team === 'ENEMY' && unit.intent) {
      unit.intent = null;
    }
    ctx.events.push({ type: 'STATUS_APPLIED', unitId: unit.id, status: 'SMOKE' });
  } else if (tile.hazard === 'MINE') {
    tile.hazard = 'NONE';
    ctx.events.push({
      type: 'TILE_CHANGED',
      pos: { ...unit.pos },
      terrain: tile.terrain,
      hazard: tile.hazard,
    });
    dealUnitDamage(ctx, unit, 2, 'MINE');
  }
}

function applyDisplacement(
  ctx: ResolutionContext,
  unit: UnitState,
  dir: Vec2i,
  steps: number,
  domino: boolean,
  stopBeforePos?: Vec2i
): void {
  if (unit.hp <= 0 || steps <= 0 || (dir.x === 0 && dir.y === 0)) return;
  const bumpDmg = 1 + (ctx.state.bumpBonusDamage ?? 0);

  for (let s = 0; s < steps; s++) {
    if (unit.hp <= 0) break;
    const nextPos = { x: unit.pos.x + dir.x, y: unit.pos.y + dir.y };

    if (stopBeforePos && nextPos.x === stopBeforePos.x && nextPos.y === stopBeforePos.y) {
      break;
    }

    if (!inBounds(nextPos, ctx.state.gridSize)) {
      break;
    }

    const nextTile = getTile(ctx.state, nextPos)!;
    const blockerUnit = getUnitAt(ctx.state, nextPos);

    if (blockerUnit) {
      ctx.events.push({
        type: 'COLLIDED',
        unitId: unit.id,
        at: { ...unit.pos },
        intoPos: nextPos,
        targetUnitId: blockerUnit.id,
      });
      dealUnitDamage(ctx, unit, bumpDmg, 'BUMP');
      dealUnitDamage(ctx, blockerUnit, bumpDmg, 'BUMP');
      if (domino && blockerUnit.hp > 0) {
        applyDisplacement(ctx, blockerUnit, dir, 1, false);
      }
      break;
    }

    if (isImpassableTerrain(nextTile)) {
      ctx.events.push({
        type: 'COLLIDED',
        unitId: unit.id,
        at: { ...unit.pos },
        intoPos: nextPos,
      });
      dealUnitDamage(ctx, unit, bumpDmg, 'BUMP');
      damageTerrainOrStructure(ctx, nextPos, 1);
      break;
    }

    const from = { ...unit.pos };
    unit.pos = nextPos;
    ctx.events.push({ type: 'PUSHED', unitId: unit.id, from, to: nextPos });

    applyTileEntryEffects(ctx, unit);
    if (unit.hp <= 0) break;
  }

  cleanupBrokenWebs(ctx);
}

function cleanupBrokenWebs(ctx: ResolutionContext): void {
  for (const id of getSortedLivingUnitIds(ctx.state)) {
    const u = ctx.state.units[id];
    if (!u || u.webbedByEnemyId === null) continue;
    const webber = ctx.state.units[u.webbedByEnemyId];
    if (!webber || webber.hp <= 0 || manhattan(u.pos, webber.pos) > 1) {
      u.webbedByEnemyId = null;
      u.statuses &= ~STATUS_WEBBED;
    }
  }
}

function applyWeaponStatus(
  ctx: ResolutionContext,
  unit: UnitState,
  status: NonNullable<WeaponDef['applyStatus']>,
  attackerId: number
): void {
  if (unit.hp <= 0) return;
  if (status === 'FIRE') {
    unit.statuses |= STATUS_FIRE;
    unit.statuses &= ~STATUS_FROZEN;
  } else if (status === 'ACID') {
    unit.statuses |= STATUS_ACID;
  } else if (status === 'FROZEN') {
    if ((unit.statuses & STATUS_FIRE) !== 0) {
      unit.statuses &= ~STATUS_FIRE;
    } else {
      unit.statuses |= STATUS_FROZEN;
      if (unit.team === 'ENEMY') unit.intent = null;
    }
  } else if (status === 'SMOKE') {
    unit.statuses &= ~STATUS_FIRE;
    if (unit.team === 'ENEMY') unit.intent = null;
  } else if (status === 'WEB') {
    unit.statuses |= STATUS_WEBBED;
    unit.webbedByEnemyId = attackerId;
  }
  ctx.events.push({ type: 'STATUS_APPLIED', unitId: unit.id, status });
}

function applyTileHazardChange(ctx: ResolutionContext, pos: Vec2i, hazard: HazardType): void {
  const tile = getTile(ctx.state, pos);
  if (!tile || tile.terrain === 'WATER' || tile.terrain === 'CHASM') return;
  if (hazard === 'MINE' && (tile.structureHp > 0 || isImpassableTerrain(tile))) return;
  tile.hazard = hazard;
  ctx.events.push({
    type: 'TILE_CHANGED',
    pos: { ...pos },
    terrain: tile.terrain,
    hazard: tile.hazard,
  });
  const occ = getUnitAt(ctx.state, pos);
  if (occ && hazard === 'SMOKE') {
    occ.statuses &= ~STATUS_FIRE;
    if (occ.team === 'ENEMY') occ.intent = null;
  } else if (occ && hazard === 'MINE') {
    tile.hazard = 'NONE';
    dealUnitDamage(ctx, occ, 2, 'MINE');
  }
}

function resolveWeaponExecution(
  ctx: ResolutionContext,
  attacker: UnitState,
  slot: WeaponSlot,
  rawTarget: Vec2i
): void {
  const weapon = WEAPONS[slot.weaponId];
  if (!weapon) return;

  const remAgg =
    attacker.team === 'PLAYER' ? aggregateRemnantEffects(ctx.state.activeRemnants ?? []) : null;

  const alphaBonus = attacker.team === 'ENEMY' && attacker.isAlpha ? 1 : 0;
  const endlessEnemyDmg = attacker.team === 'ENEMY' ? (ctx.state.enemyDmgBonus ?? 0) : 0;
  const deliveryRemnantBonus = remAgg
    ? weapon.delivery === 'MELEE'
      ? remAgg.meleeBonusDmg
      : weapon.delivery === 'LINE'
      ? remAgg.lineBonusDmg
      : weapon.delivery === 'ARTILLERY' || weapon.delivery === 'SELF_NOVA'
      ? remAgg.artilleryBonusDmg
      : 0
    : 0;
  const playerRemnantDmg = remAgg ? remAgg.flatWeaponDmg + deliveryRemnantBonus : 0;

  const totalDamage =
    weapon.damage > 0
      ? weapon.damage + slot.upgradedDmg + alphaBonus + endlessEnemyDmg + playerRemnantDmg
      : 0;
  const compassBonus = remAgg ? remAgg.pushBonus : 0;
  const totalPush =
    weapon.pushDistance > 0
      ? weapon.pushDistance + slot.upgradedPush + compassBonus
      : weapon.pushDistance < 0
      ? weapon.pushDistance + slot.upgradedPush - compassBonus
      : 0;

  let target = { ...rawTarget };
  if (weapon.delivery === 'LINE') {
    const dir = stepDir(attacker.pos, rawTarget);
    const impact = traceLineImpact(ctx.state, attacker.pos, dir, weapon.maxRange);
    if (!impact) return;
    target = impact;
  }

  ctx.events.push({
    type: 'WEAPON_FIRED',
    unitId: attacker.id,
    weaponId: weapon.id,
    from: { ...attacker.pos },
    target: { ...target },
    delivery: weapon.delivery,
  });

  if (weapon.delivery === 'SWAP') {
    const targetUnit = getUnitAt(ctx.state, target);
    if (!targetUnit || targetUnit.id === attacker.id) return;
    const posA = { ...attacker.pos };
    const posB = { ...targetUnit.pos };
    attacker.pos = posB;
    targetUnit.pos = posA;
    ctx.events.push({
      type: 'SWAPPED',
      unitAId: attacker.id,
      unitBId: targetUnit.id,
      posA,
      posB,
    });
    const pair = [attacker, targetUnit].sort((a, b) => a.id - b.id);
    for (const u of pair) {
      applyTileEntryEffects(ctx, u);
    }
    cleanupBrokenWebs(ctx);
    return;
  }

  if (weapon.delivery === 'SELF_NOVA') {
    if (weapon.shieldTarget) {
      attacker.shield = true;
      ctx.events.push({ type: 'STATUS_APPLIED', unitId: attacker.id, status: 'SHIELD' });
    }
    resolveRadialNeighbors(ctx, attacker.pos, weapon, slot.upgradedDmg, attacker.id);
    return;
  }

  if (weapon.applyTileHazard) {
    applyTileHazardChange(ctx, target, weapon.applyTileHazard);
  }

  const targetUnit = getUnitAt(ctx.state, target);
  if (targetUnit && targetUnit.hp > 0) {
    let killed = false;
    let statusAllowed = true;
    const voltaicBonus =
      remAgg &&
      totalDamage > 0 &&
      remAgg.statusTargetBonusDmg > 0 &&
      (targetUnit.statuses & (STATUS_FIRE | STATUS_ACID | STATUS_WEBBED)) !== 0
        ? remAgg.statusTargetBonusDmg
        : 0;
    const finalTargetDamage = totalDamage + voltaicBonus;
    if (finalTargetDamage > 0) {
      const dmgRes = dealUnitDamage(ctx, targetUnit, finalTargetDamage, 'WEAPON');
      killed = dmgRes.killed;
      statusAllowed = dmgRes.hitLanded;
    }
    if (!killed && statusAllowed && weapon.applyStatus) {
      applyWeaponStatus(ctx, targetUnit, weapon.applyStatus, attacker.id);
    }
    if (!killed && statusAllowed && remAgg && finalTargetDamage > 0) {
      if (remAgg.weaponApplyFire) {
        applyWeaponStatus(ctx, targetUnit, 'FIRE', attacker.id);
      }
      if (remAgg.weaponApplyAcid) {
        applyWeaponStatus(ctx, targetUnit, 'ACID', attacker.id);
      }
    }
    if (!killed && targetUnit.hp > 0 && totalPush !== 0) {
      const pushDir =
        totalPush > 0 ? stepDir(attacker.pos, target) : stepDir(target, attacker.pos);
      applyDisplacement(
        ctx,
        targetUnit,
        pushDir,
        Math.abs(totalPush),
        Boolean(weapon.dominoPush),
        totalPush < 0 ? attacker.pos : undefined
      );
    }
  } else if (totalDamage > 0) {
    damageTerrainOrStructure(ctx, target, totalDamage);
  }

  if (weapon.aoePushOutward || weapon.aoeDamageNeighbors) {
    resolveRadialNeighbors(ctx, target, weapon, 0, attacker.id);
  }
}

function resolveRadialNeighbors(
  ctx: ResolutionContext,
  center: Vec2i,
  weapon: WeaponDef,
  bonusNeighborDmg: number,
  attackerId: number
): void {
  const neighborTiles: Vec2i[] = [];
  for (const d of ORTHO_DIRS) {
    const p = { x: center.x + d.x, y: center.y + d.y };
    if (inBounds(p, ctx.state.gridSize)) neighborTiles.push(p);
  }
  const snapshot = neighborTiles
    .map((pos) => ({
      pos,
      dir: { x: pos.x - center.x, y: pos.y - center.y },
      unit: getUnitAt(ctx.state, pos),
      dist: manhattan(center, pos),
    }))
    .sort((a, b) => (a.pos.y !== b.pos.y ? a.pos.y - b.pos.y : a.pos.x - b.pos.x));

  const neighborDmg =
    (weapon.aoeDamageNeighbors ?? 0) + (weapon.aoeDamageNeighbors ? bonusNeighborDmg : 0);

  if (neighborDmg > 0) {
    for (const entry of snapshot) {
      if (entry.unit && entry.unit.hp > 0) {
        const res = dealUnitDamage(ctx, entry.unit, neighborDmg, 'WEAPON');
        if (!res.killed && res.hitLanded && weapon.applyStatus && weapon.delivery === 'SELF_NOVA') {
          applyWeaponStatus(ctx, entry.unit, weapon.applyStatus, attackerId);
        }
      } else {
        damageTerrainOrStructure(ctx, entry.pos, neighborDmg);
      }
    }
  } else if (weapon.delivery === 'SELF_NOVA' && weapon.applyStatus) {
    for (const entry of snapshot) {
      if (entry.unit && entry.unit.hp > 0) {
        applyWeaponStatus(ctx, entry.unit, weapon.applyStatus, attackerId);
      }
    }
  }

  if (weapon.aoePushOutward) {
    const pushList = [...snapshot].sort((a, b) => {
      if (b.dist !== a.dist) return b.dist - a.dist;
      return a.pos.y !== b.pos.y ? a.pos.y - b.pos.y : a.pos.x - b.pos.x;
    });
    for (const entry of pushList) {
      if (entry.unit && entry.unit.hp > 0) {
        applyDisplacement(ctx, entry.unit, entry.dir, 1, false);
      }
    }
  }
}

function runEndOfPlayerTurnSequence(ctx: ResolutionContext): void {
  const { state, events } = ctx;
  ctx.activeAttackerId = null;

  state.phase = 'ENEMY_ACTING';
  events.push({ type: 'PHASE_CHANGED', phase: 'ENEMY_ACTING', turnNumber: state.turnNumber });

  const remAgg = aggregateRemnantEffects(state.activeRemnants ?? []);

  // Adjacent Aura Damage from Ancient Remnants (before enemy actions)
  if (remAgg.auraAdjacentEnemyDmg > 0) {
    const livingPlayers = getSortedLivingUnitIds(state)
      .map((id) => state.units[id])
      .filter((u): u is UnitState => Boolean(u && u.team === 'PLAYER' && u.hp > 0));
    for (const id of getSortedLivingUnitIds(state)) {
      const enemy = state.units[id];
      if (!enemy || enemy.team !== 'ENEMY' || enemy.hp <= 0) continue;
      const isAdj = livingPlayers.some((p) => manhattan(p.pos, enemy.pos) === 1);
      if (isAdj) {
        dealUnitDamage(ctx, enemy, remAgg.auraAdjacentEnemyDmg, 'ENV');
        drainDeathQueue(ctx);
        if (checkImmediateWinLoss(ctx)) return;
      }
    }
  }

  for (const id of getSortedLivingUnitIds(state)) {
    const u = state.units[id];
    if (u && u.team === 'ENEMY' && (u.statuses & STATUS_FIRE) !== 0) {
      dealUnitDamage(ctx, u, 1, 'FIRE');
      drainDeathQueue(ctx);
      if (checkImmediateWinLoss(ctx)) return;
    }
  }

  for (const enemyId of [...state.enemyOrder]) {
    const enemy = state.units[enemyId];
    if (!enemy || enemy.hp <= 0 || enemy.team !== 'ENEMY') continue;
    if (!enemy.intent) continue;

    const resolved = resolveEnemyIntentImpact(state, enemy);
    if (!resolved.impact || !resolved.weapon) {
      enemy.intent = null;
      continue;
    }

    const slot: WeaponSlot = { weaponId: resolved.weapon.id, upgradedDmg: 0, upgradedPush: 0 };
    resolveWeaponExecution(ctx, enemy, slot, resolved.impact);
    enemy.intent = null;
    drainDeathQueue(ctx);
    cleanupBrokenWebs(ctx);
    if (checkImmediateWinLoss(ctx)) return;
  }

  // Step 5: Theme-Specific Environmental Hazards
  state.phase = 'ENV_HAZARD';
  events.push({ type: 'PHASE_CHANGED', phase: 'ENV_HAZARD', turnNumber: state.turnNumber });
  const sortedEnv = [...state.envTelegraphs].sort((a, b) =>
    a.pos.y !== b.pos.y ? a.pos.y - b.pos.y : a.pos.x - b.pos.x
  );
  state.envTelegraphs = [];
  for (const env of sortedEnv) {
    const tile = getTile(state, env.pos);
    const u = getUnitAt(state, env.pos);

    if (env.kind === 'FLASH_FLOOD' && tile && tile.terrain === 'GROUND' && tile.structureHp === 0) {
      tile.terrain = 'WATER';
      events.push({
        type: 'TILE_CHANGED',
        pos: { ...env.pos },
        terrain: tile.terrain,
        hazard: tile.hazard,
      });
    } else if (env.kind === 'KILN_SPARK') {
      applyTileHazardChange(ctx, env.pos, 'FIRE');
    } else if (env.kind === 'BOILER_VENT') {
      applyTileHazardChange(ctx, env.pos, 'SMOKE');
    }

    if (u && u.hp > 0) {
      const dmgRes = env.damage > 0 ? dealUnitDamage(ctx, u, env.damage, 'ENV') : { killed: false };
      if (!dmgRes.killed && env.pushDir && u.hp > 0) {
        applyDisplacement(ctx, u, env.pushDir, env.pushDistance ?? 1, false);
      } else if (!dmgRes.killed && env.kind === 'FLASH_FLOOD' && u.hp > 0) {
        applyTileEntryEffects(ctx, u);
      }
    } else if (env.damage > 0) {
      damageTerrainOrStructure(ctx, env.pos, env.damage);
    }

    drainDeathQueue(ctx);
    if (checkImmediateWinLoss(ctx)) return;
  }

  // Step 6: SPAWN_PHASE & Victory Check
  state.phase = 'SPAWN_PHASE';
  events.push({ type: 'PHASE_CHANGED', phase: 'SPAWN_PHASE', turnNumber: state.turnNumber });

  if (state.turnNumber >= state.maxTurns) {
    state.phase = 'BATTLE_WON';
    updateBonusObjectiveProgress(state);
    events.push({ type: 'BATTLE_ENDED', outcome: 'BATTLE_WON' });
    return;
  }

  for (let y = 0; y < state.gridSize; y++) {
    for (let x = 0; x < state.gridSize; x++) {
      const tile = getTile(state, { x, y })!;
      if (!tile.spawnMarker) continue;
      if (tile.spawnMarker.turnsUntilSpawn > 1) {
        tile.spawnMarker.turnsUntilSpawn -= 1;
        continue;
      }
      const blocker = getUnitAt(state, { x, y });
      if (blocker) {
        events.push({ type: 'SPAWN_BLOCKED', pos: { x, y }, blockerUnitId: blocker.id });
        dealUnitDamage(ctx, blocker, 1, 'SPAWN');
        drainDeathQueue(ctx);
        if (checkImmediateWinLoss(ctx)) return;
      } else {
        const defId = tile.spawnMarker.enemyDefId;
        const isAlpha = Boolean(tile.spawnMarker.isAlpha);
        tile.spawnMarker = null;
        spawnEnemyUnit(ctx, defId, { x, y }, isAlpha);
      }
    }
  }

  const livingEnemies = getSortedLivingUnitIds(state).filter(
    (id) => state.units[id]?.team === 'ENEMY'
  );
  const anySpawns = state.tiles.some((t) => t.spawnMarker !== null);
  if (livingEnemies.length === 0 && !anySpawns && state.turnNumber >= 2) {
    state.phase = 'BATTLE_WON';
    updateBonusObjectiveProgress(state);
    events.push({ type: 'BATTLE_ENDED', outcome: 'BATTLE_WON' });
    return;
  }

  planAllEnemiesAndNextSpawns(ctx);

  state.turnNumber += 1;
  state.phase = 'PLAYER_TURN';
  events.push({ type: 'PHASE_CHANGED', phase: 'PLAYER_TURN', turnNumber: state.turnNumber });

  for (const id of getSortedLivingUnitIds(state)) {
    const u = state.units[id];
    if (u && u.team === 'PLAYER') {
      u.moved = false;
      u.acted = false;
      if (remAgg.turnStartRegen > 0 && u.hp > 0 && u.hp < u.maxHp) {
        const before = u.hp;
        u.hp = Math.min(u.maxHp, u.hp + remAgg.turnStartRegen);
        events.push({ type: 'REPAIRED', unitId: u.id, healAmount: u.hp - before });
      }
      if ((u.statuses & STATUS_FIRE) !== 0) {
        dealUnitDamage(ctx, u, 1, 'FIRE');
        drainDeathQueue(ctx);
        if (checkImmediateWinLoss(ctx)) return;
      }
    }
  }

  state.undoMoveStack = [];
  state.turnStartSnapshotJson = JSON.stringify({ ...state, turnStartSnapshotJson: '' });
}

function spawnEnemyUnit(
  ctx: ResolutionContext,
  defId: string,
  pos: Vec2i,
  isAlpha = false
): UnitState | null {
  const def = ENEMY_DEFS[defId];
  if (!def) return null;
  const rng = new SeededRng(ctx.state.rngState);
  const id = ctx.state.nextEntityId++;
  const endlessHpBonus = ctx.state.enemyHpBonus ?? 0;
  const maxHp = def.maxHp + (isAlpha ? 1 : 0) + endlessHpBonus;
  const armorRoll = (ctx.state.enemyArmorChancePct ?? 0) > 0 && rng.nextInt(100) < (ctx.state.enemyArmorChancePct ?? 0);
  const shieldRoll = (ctx.state.enemyShieldChancePct ?? 0) > 0 && rng.nextInt(100) < (ctx.state.enemyShieldChancePct ?? 0);
  ctx.state.rngState = rng.getState();

  const unit: UnitState = {
    id,
    team: 'ENEMY',
    defId: def.id,
    nameKey: def.nameKey,
    pos: { ...pos },
    hp: maxHp,
    maxHp,
    armor: def.armor || armorRoll,
    shield: shieldRoll,
    statuses: 0,
    moveRange: def.moveRange,
    moved: false,
    acted: false,
    flying: def.flying,
    massive: def.massive,
    explodeOnDeath: def.explodeOnDeath,
    explodeOnAnyDeath: def.explodeOnAnyDeath,
    priority: def.priority,
    weapons: def.weaponIds.map((wid) => ({ weaponId: wid, upgradedDmg: 0, upgradedPush: 0 })),
    intent: null,
    webbedByEnemyId: null,
    xp: 0,
    level: 1,
    isAlpha: isAlpha || undefined,
  };
  ctx.state.units[id] = unit;
  ctx.events.push({ type: 'SPAWNED', unitId: id, defId, pos: { ...pos } });
  applyTileEntryEffects(ctx, unit);
  const remAgg = aggregateRemnantEffects(ctx.state.activeRemnants ?? []);
  if (unit.hp > 0 && remAgg.enemySpawnDmg > 0) {
    dealUnitDamage(ctx, unit, remAgg.enemySpawnDmg, 'SPAWN');
  }
  drainDeathQueue(ctx);
  return unit;
}

export function planAllEnemiesAndNextSpawns(ctx: ResolutionContext): void {
  const { state, events } = ctx;
  const rng = new SeededRng(state.rngState);

  const livingEnemyIds = getSortedLivingUnitIds(state).filter(
    (id) => state.units[id]?.team === 'ENEMY'
  );

  for (const id of livingEnemyIds) {
    const enemy = state.units[id];
    if (!enemy || enemy.hp <= 0) continue;

    const choice = chooseEnemyMoveAndIntent(state, id);
    if (choice.dest.x !== enemy.pos.x || choice.dest.y !== enemy.pos.y) {
      const from = { ...enemy.pos };
      enemy.pos = { ...choice.dest };
      events.push({ type: 'MOVED', unitId: enemy.id, from, to: { ...choice.dest } });
      applyTileEntryEffects(ctx, enemy);
      drainDeathQueue(ctx);
    }

    if (enemy.hp > 0) {
      enemy.intent = choice.intent;
      if (choice.intent?.webbedTargetId !== undefined) {
        const target = state.units[choice.intent.webbedTargetId];
        if (target && target.hp > 0 && manhattan(enemy.pos, target.pos) === 1) {
          target.statuses |= STATUS_WEBBED;
          target.webbedByEnemyId = enemy.id;
          events.push({ type: 'STATUS_APPLIED', unitId: target.id, status: 'WEB' });
        }
      }
    }
  }

  const activeEnemies = getSortedLivingUnitIds(state)
    .map((id) => state.units[id])
    .filter((u): u is UnitState => Boolean(u && u.team === 'ENEMY' && u.hp > 0));

  activeEnemies.sort((a, b) => (a.priority !== b.priority ? a.priority - b.priority : a.id - b.id));
  state.enemyOrder = activeEnemies.map((e) => e.id);

  // Schedule new spawn markers (higher cap in Hard/Ironman & Endless Waves)
  const waveExtraCap =
    state.mode === 'ENDLESS' ? Math.min(3, Math.floor(((state.endlessWave ?? 1) - 1) / 3)) : 0;
  const maxActiveEnemies = (state.difficulty === 'NORMAL' ? 5 : 6) + waveExtraCap;
  if (state.turnNumber < state.maxTurns - 1 && activeEnemies.length < maxActiveEnemies) {
    const desiredSpawns = activeEnemies.length <= 2 ? 2 : state.mode === 'ENDLESS' && (state.endlessWave ?? 1) >= 6 ? 2 : 1;
    const candidates = state.tiles.filter(
      (t) =>
        t.y <= 3 &&
        t.terrain === 'GROUND' &&
        t.structureHp === 0 &&
        t.spawnMarker === null &&
        t.hazard !== 'MINE' &&
        !getUnitAt(state, { x: t.x, y: t.y })
    );
    for (let i = 0; i < desiredSpawns && candidates.length > 0; i++) {
      const pickIdx = rng.nextInt(candidates.length);
      const chosen = candidates.splice(pickIdx, 1)[0];
      const defId = rng.pick(state.enemyWavePool);
      const isAlpha = state.alphaChancePct > 0 && rng.nextInt(100) < state.alphaChancePct;
      chosen.spawnMarker = { enemyDefId: defId, turnsUntilSpawn: 1, isAlpha: isAlpha || undefined };
    }
  }

  // Schedule biome-specific environmental hazard telegraphs
  if (state.turnNumber < state.maxTurns) {
    const groundFree = state.tiles.filter(
      (t) => t.terrain === 'GROUND' && t.structureHp === 0 && t.y >= 1 && t.y <= 5
    );
    const edgeTiles = state.tiles.filter(
      (t) => t.terrain === 'GROUND' && t.structureHp === 0 && (t.x === 0 || t.x === 7 || t.y === 0)
    );

    if (state.themeId === 'salt_signal' && edgeTiles.length > 0 && state.turnNumber % 2 === 1) {
      const tile = rng.pick(edgeTiles);
      const pushDir =
        tile.x === 0 ? { x: 1, y: 0 } : tile.x === 7 ? { x: -1, y: 0 } : { x: 0, y: 1 };
      state.envTelegraphs.push({
        kind: 'TIDAL_SURGE',
        pos: { x: tile.x, y: tile.y },
        pushDir,
        pushDistance: 1,
        damage: 1,
      });
    } else if (state.themeId === 'kiln_flood' && groundFree.length > 0) {
      const tile = rng.pick(groundFree);
      if (state.turnNumber % 2 === 1) {
        state.envTelegraphs.push({
          kind: 'FLASH_FLOOD',
          pos: { x: tile.x, y: tile.y },
          pushDir: { x: 0, y: 1 },
          pushDistance: 1,
          damage: 0,
        });
      } else {
        state.envTelegraphs.push({
          kind: 'KILN_SPARK',
          pos: { x: tile.x, y: tile.y },
          damage: 1,
        });
      }
    } else if (state.themeId === 'railbreaker' && groundFree.length > 0) {
      const tile = rng.pick(groundFree);
      if (state.turnNumber % 2 === 1) {
        state.envTelegraphs.push({
          kind: 'BOILER_VENT',
          pos: { x: tile.x, y: tile.y },
          damage: 2,
        });
      } else {
        state.envTelegraphs.push({
          kind: 'RAIL_SURGE',
          pos: { x: tile.x, y: tile.y },
          pushDir: { x: tile.x < 4 ? 1 : -1, y: 0 },
          pushDistance: 2,
          damage: 1,
        });
      }
    }
  }

  state.rngState = rng.getState();
}

function checkImmediateWinLoss(ctx: ResolutionContext): boolean {
  const { state, events } = ctx;
  const livingPlayers = getSortedLivingUnitIds(state).filter(
    (id) => state.units[id]?.team === 'PLAYER'
  );

  if (state.integrity <= 0 || livingPlayers.length === 0) {
    if (livingPlayers.length === 0) {
      state.integrity = 0;
    }
    state.phase = 'BATTLE_LOST';
    events.push({ type: 'BATTLE_ENDED', outcome: 'BATTLE_LOST' });
    return true;
  }

  return false;
}
