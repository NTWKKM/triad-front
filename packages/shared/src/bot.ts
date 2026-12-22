import { DEFAULT_GAME_CONFIG } from './config.js';
import { SeededRng } from './rng.js';
import { applyCommand, getBuildingCost, getMineCount, oppositeSide } from './simulation.js';
import type {
  BuildingType,
  CommandResult,
  GameConfig,
  GameState,
  Side,
  SimCommand,
} from './types.js';

export type BotStyle = 'balanced' | 'aggressive' | 'economic';

export interface BotOptions {
  side: Side;
  seed?: number;
  style?: BotStyle;
  decisionIntervalSeconds?: number;
  initialDelaySeconds?: number;
}

const UPGRADE_PRIORITY: Record<BuildingType, number> = {
  special: 5,
  siege: 4,
  tank: 3,
  ranged: 2,
  melee: 1,
  tower: 0,
  mine: 0,
};

/**
 * Deterministic, rule-compliant AI opponent.
 * Every action is issued via `applyCommand`, obeying identical gold, slot,
 * and tech rules as a human player (reusable for PvP practice & Phase 6 balance sims).
 */
export class BotController {
  public readonly side: Side;
  public readonly style: BotStyle;
  private readonly decisionInterval: number;
  private readonly initialDelay: number;
  private timer: number;
  private rng: SeededRng;

  constructor(options: BotOptions, config: GameConfig = DEFAULT_GAME_CONFIG) {
    this.side = options.side;
    this.style = options.style ?? 'balanced';
    this.decisionInterval =
      options.decisionIntervalSeconds ?? config.bot.decisionIntervalSeconds;
    this.initialDelay = options.initialDelaySeconds ?? 1.2;
    this.timer = this.initialDelay;
    const baseSeed = (options.seed ?? 4242) ^ (this.side === 'left' ? 0x13579bdf : 0x2468ace0);
    this.rng = new SeededRng(baseSeed >>> 0);
  }

  public reset(seed?: number): void {
    this.timer = this.initialDelay;
    if (seed !== undefined) {
      const baseSeed = seed ^ (this.side === 'left' ? 0x13579bdf : 0x2468ace0);
      this.rng = new SeededRng(baseSeed >>> 0);
    }
  }

  public step(
    state: GameState,
    dt: number,
    config: GameConfig = DEFAULT_GAME_CONFIG,
    onCommand?: (command: SimCommand) => void
  ): CommandResult | null {
    if (state.winner !== null) return null;
    this.timer -= dt;
    if (this.timer > 1e-9) return null;
    this.timer = this.decisionInterval;

    const cmd = this.decideCommand(state, config);
    if (!cmd) return null;
    const result = applyCommand(state, cmd, config);
    if (result.ok && onCommand) {
      onCommand(cmd);
    }
    return result;
  }

  public decideCommand(
    state: GameState,
    config: GameConfig = DEFAULT_GAME_CONFIG
  ): SimCommand | null {
    if (state.winner !== null) return null;

    const player = state.players[this.side];
    const enemySide = oppositeSide(this.side);
    const enemy = state.players[enemySide];

    // 0a. Pick pending Power Card (prefer higher tier: epic > rare > common)
    if (player.pendingPowerCardOffer && player.pendingPowerCardOffer.choices.length > 0) {
      const tierRank = { epic: 3, rare: 2, common: 1 } as const;
      let bestCardId = player.pendingPowerCardOffer.choices[0]!;
      let bestScore = -1;
      for (const cid of player.pendingPowerCardOffer.choices) {
        const cfg = config.wow.powerCards.cards.find((c) => c.id === cid);
        const score = cfg ? tierRank[cfg.tier] : 0;
        if (score > bestScore) {
          bestScore = score;
          bestCardId = cid;
        }
      }
      return { type: 'choose_power_card', side: this.side, cardId: bestCardId };
    }

    // 0b. Cast Race Ultimate when ready at Tech 3
    if (
      player.techLevel >= config.wow.ultimates.requiredTechLevel &&
      player.ultimateGauge >= config.wow.ultimates.maxGauge
    ) {
      const alliedCount = state.units.filter((u) => u.side === this.side && u.hp > 0).length;
      const enemyCount = state.units.filter((u) => u.side === enemySide && u.hp > 0).length;
      const shouldCast =
        (player.race === 'human' && alliedCount >= 3) ||
        (player.race === 'swarm' && player.recentDeaths.length >= 4) ||
        (player.race === 'mech' && enemyCount >= 3);
      if (shouldCast) {
        return { type: 'cast_ultimate', side: this.side };
      }
    }

    const mines = getMineCount(player);
    const towers = player.buildings.filter((b) => b.type === 'tower').length;
    const spawners = player.buildings.filter((b) => config.buildings[b.type].kind === 'spawner');
    const hasFreeSlot = player.buildings.length < player.maxSlots;

    // 1. Tech progression (with short saving window so bot reliably reaches Tech 2 & 3)
    if (player.techLevel === 1 && !player.techUpgrade && spawners.length >= config.bot.tech2MinSpawners) {
      const t2Cost = config.base.techLevels['2']?.upgradeCost ?? 400;
      if (player.gold >= t2Cost) {
        return { type: 'upgrade_tech', side: this.side };
      }
      if (player.gold >= t2Cost * 0.72) {
        return null;
      }
    } else if (
      player.techLevel === 2 &&
      !player.techUpgrade &&
      spawners.length >= config.bot.tech3MinSpawners
    ) {
      const t3Cost = config.base.techLevels['3']?.upgradeCost ?? 900;
      if (player.gold >= t3Cost) {
        return { type: 'upgrade_tech', side: this.side };
      }
      if (player.gold >= t3Cost * 0.78) {
        return null;
      }
    }

    // 2. Lv2 Spawner upgrades once Tech 2+ is unlocked
    if (player.techLevel >= 2 && spawners.length > 0) {
      const upgradeable = spawners
        .filter((b) => b.level === 1 && config.buildings[b.type].canUpgradeLv2)
        .sort((a, b) => UPGRADE_PRIORITY[b.type] - UPGRADE_PRIORITY[a.type]);

      const candidate = upgradeable[0];
      if (candidate) {
        const upgCost = config.buildings[candidate.type].cost;
        const slotsAlmostFull = player.buildings.length >= player.maxSlots - 1;
        if (slotsAlmostFull && player.gold >= upgCost) {
          return { type: 'upgrade_building', side: this.side, buildingId: candidate.id };
        }
        if (spawners.length >= 4 && player.gold >= upgCost + 120) {
          return { type: 'upgrade_building', side: this.side, buildingId: candidate.id };
        }
      }
    }

    if (!hasFreeSlot) {
      return null;
    }

    // 3. Defense Towers when under pressure or establishing Tech 2 perimeter
    const baseHpPct = player.baseHp / player.baseMaxHp;
    if (player.techLevel >= 2) {
      const desiredTowers = baseHpPct < 0.7 ? 2 : config.bot.targetTowersTech2;
      if (towers < desiredTowers && spawners.length >= 3) {
        const towerCost = getBuildingCost(player, 'tower', config);
        if (player.gold >= towerCost) {
          return { type: 'build', side: this.side, buildingType: 'tower' };
        }
      }
    }

    // 4. Economy (Mines) — Human values mines higher due to +15% passive
    const styleMineDelta = this.style === 'economic' ? 1 : this.style === 'aggressive' ? -1 : 0;
    const raceMineDelta = player.race === 'human' ? 1 : 0;
    const baseTargetMines =
      player.techLevel === 1 ? config.bot.targetMinesTech1 : config.bot.targetMinesTech2;
    const targetMines = Math.max(1, baseTargetMines + styleMineDelta + raceMineDelta);

    if (spawners.length >= 2 && mines < targetMines) {
      const mineCost = getBuildingCost(player, 'mine', config);
      if (player.gold >= mineCost) {
        return { type: 'build', side: this.side, buildingType: 'mine' };
      }
    }

    // 5. Tech 3 Race Special building
    if (player.techLevel >= 3) {
      const specialCount = spawners.filter((b) => b.type === 'special').length;
      if (specialCount < 2) {
        const specialCost = getBuildingCost(player, 'special', config);
        if (player.gold >= specialCost) {
          return { type: 'build', side: this.side, buildingType: 'special' };
        }
        if (player.gold >= specialCost * 0.8) {
          return null;
        }
      }
    }

    // 6. Counter-picking spawner choice based on enemy army & towers
    const chosen = this.chooseSpawner(state, enemySide, config);
    const cost = getBuildingCost(player, chosen, config);
    if (player.gold >= cost) {
      return { type: 'build', side: this.side, buildingType: chosen };
    }

    // Fallback to melee if affordable and army is very small
    if (spawners.length < 2) {
      const meleeCost = getBuildingCost(player, 'melee', config);
      if (player.gold >= meleeCost) {
        return { type: 'build', side: this.side, buildingType: 'melee' };
      }
    }

    // Check enemy building count to avoid stalling when saving for expensive T2 unit
    if (enemy.buildings.length > player.buildings.length + 1) {
      const rangedCost = getBuildingCost(player, 'ranged', config);
      if (player.gold >= rangedCost) {
        return { type: 'build', side: this.side, buildingType: 'ranged' };
      }
    }

    return null;
  }

  private chooseSpawner(
    state: GameState,
    enemySide: Side,
    config: GameConfig
  ): BuildingType {
    const player = state.players[this.side];
    const enemy = state.players[enemySide];

    let enemyLight = 0;
    let enemyHeavy = 0;
    for (const u of state.units) {
      if (u.side !== enemySide || u.hp <= 0) continue;
      if (u.armorType === 'Light') enemyLight += 1;
      else if (u.armorType === 'Heavy') enemyHeavy += 1;
    }
    for (const b of enemy.buildings) {
      const bCfg = config.buildings[b.type];
      if (bCfg.kind !== 'spawner') continue;
      const uType = b.type === 'special' ? config.races[enemy.race].specialUnitType : bCfg.unitType;
      if (!uType) continue;
      const armorType = config.units[uType].armorType;
      if (armorType === 'Light') enemyLight += 1.5;
      else if (armorType === 'Heavy') enemyHeavy += 1.5;
    }
    const enemyTowers = state.towers.filter((t) => t.side === enemySide && t.hp > 0).length;

    const weights: Array<{ type: BuildingType; weight: number }> = [
      { type: 'melee', weight: 1.0 },
      { type: 'ranged', weight: 1.0 },
    ];
    if (player.techLevel >= 2) {
      weights.push({ type: 'tank', weight: 1.1 });
      weights.push({ type: 'siege', weight: 0.7 });
    }

    for (const entry of weights) {
      if (entry.type === 'ranged' && enemyLight > enemyHeavy + 1) {
        entry.weight *= 1.8;
      }
      if (entry.type === 'tank' && enemyHeavy >= enemyLight) {
        entry.weight *= 1.4;
      }
      if (entry.type === 'siege' && enemyTowers > 0) {
        entry.weight *= 2.2;
      }
    }

    const total = weights.reduce((acc, w) => acc + w.weight, 0);
    let roll = this.rng.nextFloat() * total;
    for (const entry of weights) {
      roll -= entry.weight;
      if (roll <= 0) return entry.type;
    }
    return 'melee';
  }
}
