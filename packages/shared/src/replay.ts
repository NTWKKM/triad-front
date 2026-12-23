import { DEFAULT_GAME_CONFIG } from './config.js';
import { applyCommand, createGameState, stepSimulation } from './simulation.js';
import type {
  BuildingType,
  CosmeticThemeConfig,
  CosmeticThemeId,
  GameConfig,
  GameMode,
  GameState,
  RaceId,
  ReplayCommandEntry,
  ReplayLog,
  ReplaySummary,
  Side,
  SimCommand,
  SimEvent,
} from './types.js';

export const COSMETIC_THEMES: Record<CosmeticThemeId, CosmeticThemeConfig> = {
  classic: {
    id: 'classic',
    name: 'Classic Heraldry',
    bannerHex: 0x2b5cc4,
    trimHex: 0xd9a84e,
    stoneTintHex: 0x5c6370,
    swatchCss: '#2b5cc4',
  },
  royal_gold: {
    id: 'royal_gold',
    name: 'Royal Aureate',
    bannerHex: 0xc9962c,
    trimHex: 0xfff0b8,
    stoneTintHex: 0x736b5e,
    swatchCss: '#c9962c',
  },
  crimson_iron: {
    id: 'crimson_iron',
    name: 'Crimson Vanguard',
    bannerHex: 0xb02a37,
    trimHex: 0xf2c97d,
    stoneTintHex: 0x524c52,
    swatchCss: '#b02a37',
  },
  emerald_jade: {
    id: 'emerald_jade',
    name: 'Emerald Citadel',
    bannerHex: 0x1f8a5b,
    trimHex: 0xd8e8a8,
    stoneTintHex: 0x54665c,
    swatchCss: '#1f8a5b',
  },
  obsidian_violet: {
    id: 'obsidian_violet',
    name: 'Obsidian Sanctum',
    bannerHex: 0x6f3cc4,
    trimHex: 0xd6b8ff,
    stoneTintHex: 0x413c4d,
    swatchCss: '#6f3cc4',
  },
};

export const COSMETIC_THEME_LIST: CosmeticThemeConfig[] = Object.values(COSMETIC_THEMES);

const VALID_COSMETICS = new Set<CosmeticThemeId>(
  COSMETIC_THEME_LIST.map((theme) => theme.id)
);
const VALID_RACES = new Set<RaceId>(['human', 'swarm', 'mech']);
const VALID_MODES = new Set<GameMode>(['skirmish', 'endless']);
const VALID_SOURCES = new Set<ReplayLog['source']>(['skirmish', 'endless', 'pvp']);
const VALID_SIDES = new Set<Side>(['left', 'right']);
const VALID_BUILDINGS = new Set<BuildingType>([
  'melee',
  'ranged',
  'tank',
  'siege',
  'tower',
  'special',
  'mine',
]);

export function parseCosmeticThemeId(raw: unknown, fallback: CosmeticThemeId = 'classic'): CosmeticThemeId {
  if (typeof raw === 'string' && VALID_COSMETICS.has(raw as CosmeticThemeId)) {
    return raw as CosmeticThemeId;
  }
  return fallback;
}

export function getCosmeticColors(
  themeId: CosmeticThemeId | undefined,
  side: Side
): { bannerHex: number; trimHex: number; stoneTintHex: number } {
  if (!themeId || themeId === 'classic') {
    return {
      bannerHex: side === 'left' ? 0x2b5cc4 : 0xa82834,
      trimHex: 0xd9a84e,
      stoneTintHex: 0x5c6370,
    };
  }
  const theme = COSMETIC_THEMES[themeId] ?? COSMETIC_THEMES.classic;
  return {
    bannerHex: theme.bannerHex,
    trimHex: theme.trimHex,
    stoneTintHex: theme.stoneTintHex,
  };
}

/**
 * Deterministic 32-bit FNV-1a checksum over key simulation state fields.
 * Used to verify bit-exact deterministic replay parity.
 */
export function computeStateChecksum(state: GameState): number {
  let hash = 0x811c9dc5;
  const mixInt = (val: number): void => {
    const n = val | 0;
    hash ^= n & 0xff;
    hash = Math.imul(hash, 0x01000193);
    hash ^= (n >>> 8) & 0xff;
    hash = Math.imul(hash, 0x01000193);
    hash ^= (n >>> 16) & 0xff;
    hash = Math.imul(hash, 0x01000193);
    hash ^= (n >>> 24) & 0xff;
    hash = Math.imul(hash, 0x01000193);
  };

  mixInt(state.tick);
  mixInt(state.rngState);
  mixInt(state.winner === 'left' ? 1 : state.winner === 'right' ? 2 : 0);

  for (const side of ['left', 'right'] as const) {
    const p = state.players[side];
    mixInt(Math.round(p.baseHp * 100));
    mixInt(Math.round(p.gold * 100));
    mixInt(p.techLevel);
    mixInt(p.buildings.length);
    mixInt(p.powerCards.length);
    mixInt(Math.round(p.ultimateGauge * 100));
  }

  mixInt(state.towers.length);
  mixInt(state.units.length);
  for (const unit of state.units) {
    mixInt(unit.id);
    mixInt(Math.round(unit.hp * 10));
    mixInt(Math.round(unit.x * 100));
    mixInt(Math.round(unit.y * 100));
  }

  return hash >>> 0;
}

export interface ReplayRecorderInit {
  id?: string;
  mode: GameMode;
  source: ReplayLog['source'];
  seed: number;
  leftRace: RaceId;
  rightRace: RaceId;
  leftName?: string;
  rightName?: string;
  leftCosmetic?: CosmeticThemeId;
  rightCosmetic?: CosmeticThemeId;
}

export class ReplayRecorder {
  public readonly id: string;
  private readonly createdAt: string;
  private readonly mode: GameMode;
  private readonly source: ReplayLog['source'];
  private readonly seed: number;
  private readonly leftRace: RaceId;
  private readonly rightRace: RaceId;
  private readonly leftName: string;
  private readonly rightName: string;
  private readonly leftCosmetic?: CosmeticThemeId;
  private readonly rightCosmetic?: CosmeticThemeId;
  private readonly commands: ReplayCommandEntry[] = [];

  constructor(init: ReplayRecorderInit) {
    const rand = Math.abs(init.seed ^ Date.now()).toString(36).slice(0, 6);
    this.id = init.id ?? `rep-${Date.now().toString(36)}-${rand}`;
    this.createdAt = new Date().toISOString();
    this.mode = init.mode;
    this.source = init.source;
    this.seed = init.seed;
    this.leftRace = init.leftRace;
    this.rightRace = init.rightRace;
    this.leftName = init.leftName?.trim() || 'Left Commander';
    this.rightName = init.rightName?.trim() || 'Right Commander';
    this.leftCosmetic = init.leftCosmetic;
    this.rightCosmetic = init.rightCosmetic;
  }

  public recordCommand(tick: number, command: SimCommand): void {
    this.commands.push({
      tick,
      command: { ...command },
    });
  }

  public getCommandCount(): number {
    return this.commands.length;
  }

  public finalize(finalState: GameState): ReplayLog {
    return {
      version: 1,
      id: this.id,
      createdAt: this.createdAt,
      mode: this.mode,
      source: this.source,
      seed: this.seed,
      leftRace: this.leftRace,
      rightRace: this.rightRace,
      leftName: this.leftName,
      rightName: this.rightName,
      leftCosmetic: this.leftCosmetic,
      rightCosmetic: this.rightCosmetic,
      commands: this.commands.map((entry) => ({
        tick: entry.tick,
        command: { ...entry.command },
      })),
      totalTicks: finalState.tick,
      winner: finalState.winner,
      finalChecksum: computeStateChecksum(finalState),
    };
  }
}

export function summarizeReplayLog(log: ReplayLog): ReplaySummary {
  return {
    id: log.id,
    createdAt: log.createdAt,
    mode: log.mode,
    source: log.source,
    seed: log.seed,
    leftRace: log.leftRace,
    rightRace: log.rightRace,
    leftName: log.leftName,
    rightName: log.rightName,
    winner: log.winner,
    totalTicks: log.totalTicks,
    commandCount: log.commands.length,
    finalChecksum: log.finalChecksum,
  };
}

export class ReplayPlayer {
  public readonly log: ReplayLog;
  private readonly config: GameConfig;
  private readonly sortedCommands: ReplayCommandEntry[];
  private commandCursor = 0;
  public state: GameState;

  constructor(log: ReplayLog, config: GameConfig = DEFAULT_GAME_CONFIG) {
    this.log = log;
    this.config = config;
    // Preserve stable order for commands sharing the same tick
    this.sortedCommands = log.commands
      .map((entry, idx) => ({ entry, idx }))
      .sort((a, b) => a.entry.tick - b.entry.tick || a.idx - b.idx)
      .map((item) => item.entry);
    this.state = this.createFreshState();
  }

  private createFreshState(): GameState {
    return createGameState({
      mode: this.log.mode,
      seed: this.log.seed,
      config: this.config,
      leftRace: this.log.leftRace,
      rightRace: this.log.rightRace,
    });
  }

  public reset(): void {
    this.state = this.createFreshState();
    this.commandCursor = 0;
  }

  public isFinished(): boolean {
    return this.state.tick >= this.log.totalTicks;
  }

  /**
   * Executes one deterministic simulation tick: applies all commands recorded at
   * the current tick, then steps the simulation forward by 1 tick.
   */
  public stepTick(): SimEvent[] {
    if (this.isFinished()) return [];
    const events: SimEvent[] = [];
    const currentTick = this.state.tick;

    while (this.commandCursor < this.sortedCommands.length) {
      const entry = this.sortedCommands[this.commandCursor];
      if (!entry || entry.tick > currentTick) break;
      this.commandCursor += 1;
      const result = applyCommand(this.state, entry.command, this.config);
      if (result.events && result.events.length > 0) {
        events.push(...result.events);
      }
    }

    const stepEvents = stepSimulation(this.state, this.config);
    if (stepEvents.length > 0) {
      events.push(...stepEvents);
    }

    // Apply any trailing commands recorded right at the final tick
    if (this.state.tick >= this.log.totalTicks) {
      while (this.commandCursor < this.sortedCommands.length) {
        const entry = this.sortedCommands[this.commandCursor];
        if (!entry || entry.tick > this.state.tick) break;
        this.commandCursor += 1;
        const result = applyCommand(this.state, entry.command, this.config);
        if (result.events && result.events.length > 0) {
          events.push(...result.events);
        }
      }
    }

    return events;
  }

  /**
   * Deterministically seeks to any tick in [0, log.totalTicks].
   * Rewinds from tick 0 when seeking backward.
   */
  public seekToTick(targetTick: number): void {
    const clamped = Math.max(0, Math.min(this.log.totalTicks, Math.floor(targetTick)));
    if (clamped < this.state.tick) {
      this.reset();
    }
    while (this.state.tick < clamped) {
      this.stepTick();
    }
  }

  public getCurrentChecksum(): number {
    return computeStateChecksum(this.state);
  }
}

export interface ReplayVerificationResult {
  ok: boolean;
  expectedChecksum: number;
  actualChecksum: number;
  expectedWinner: Side | null;
  actualWinner: Side | null;
  totalTicks: number;
}

export function verifyReplayDeterminism(
  log: ReplayLog,
  config: GameConfig = DEFAULT_GAME_CONFIG
): ReplayVerificationResult {
  const player = new ReplayPlayer(log, config);
  player.seekToTick(log.totalTicks);
  const actualChecksum = player.getCurrentChecksum();
  const actualWinner = player.state.winner;
  return {
    ok: actualChecksum === log.finalChecksum && actualWinner === log.winner,
    expectedChecksum: log.finalChecksum,
    actualChecksum,
    expectedWinner: log.winner,
    actualWinner,
    totalTicks: log.totalTicks,
  };
}

function parseSimCommand(raw: unknown): SimCommand | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.side !== 'string' || !VALID_SIDES.has(obj.side as Side)) return null;
  const side = obj.side as Side;

  switch (obj.type) {
    case 'build':
      if (typeof obj.buildingType === 'string' && VALID_BUILDINGS.has(obj.buildingType as BuildingType)) {
        return { type: 'build', side, buildingType: obj.buildingType as BuildingType };
      }
      return null;
    case 'sell':
      if (typeof obj.buildingId === 'number' && Number.isInteger(obj.buildingId)) {
        return { type: 'sell', side, buildingId: obj.buildingId };
      }
      return null;
    case 'upgrade_tech':
      return { type: 'upgrade_tech', side };
    case 'upgrade_building':
      if (typeof obj.buildingId === 'number' && Number.isInteger(obj.buildingId)) {
        return { type: 'upgrade_building', side, buildingId: obj.buildingId };
      }
      return null;
    case 'choose_power_card':
      if (typeof obj.cardId === 'string' && obj.cardId.trim().length > 0) {
        return { type: 'choose_power_card', side, cardId: obj.cardId.trim() };
      }
      return null;
    case 'reroll_power_card':
      return { type: 'reroll_power_card', side };
    case 'forge_relic':
      return { type: 'forge_relic', side };
    case 'choose_relic':
      if (typeof obj.relicId === 'string' && obj.relicId.trim().length > 0) {
        return { type: 'choose_relic', side, relicId: obj.relicId.trim() };
      }
      return null;
    case 'equip_relic':
      if (
        typeof obj.buildingId === 'number' &&
        Number.isInteger(obj.buildingId) &&
        typeof obj.relicId === 'string' &&
        obj.relicId.trim().length > 0
      ) {
        return { type: 'equip_relic', side, buildingId: obj.buildingId, relicId: obj.relicId.trim() };
      }
      return null;
    case 'cast_ultimate':
      return { type: 'cast_ultimate', side };
    default:
      return null;
  }
}

export function parseReplayLog(raw: unknown): ReplayLog | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (obj.version !== 1) return null;
  if (typeof obj.id !== 'string' || obj.id.trim().length === 0) return null;
  if (typeof obj.mode !== 'string' || !VALID_MODES.has(obj.mode as GameMode)) return null;
  if (typeof obj.source !== 'string' || !VALID_SOURCES.has(obj.source as ReplayLog['source'])) {
    return null;
  }
  if (typeof obj.seed !== 'number' || !Number.isFinite(obj.seed)) return null;
  if (typeof obj.leftRace !== 'string' || !VALID_RACES.has(obj.leftRace as RaceId)) return null;
  if (typeof obj.rightRace !== 'string' || !VALID_RACES.has(obj.rightRace as RaceId)) return null;
  if (typeof obj.totalTicks !== 'number' || !Number.isInteger(obj.totalTicks) || obj.totalTicks < 0) {
    return null;
  }
  if (typeof obj.finalChecksum !== 'number' || !Number.isFinite(obj.finalChecksum)) return null;
  if (obj.winner !== null && (typeof obj.winner !== 'string' || !VALID_SIDES.has(obj.winner as Side))) {
    return null;
  }
  if (!Array.isArray(obj.commands)) return null;

  const commands: ReplayCommandEntry[] = [];
  for (const item of obj.commands) {
    if (!item || typeof item !== 'object') return null;
    const entry = item as Record<string, unknown>;
    if (typeof entry.tick !== 'number' || !Number.isInteger(entry.tick) || entry.tick < 0) {
      return null;
    }
    const cmd = parseSimCommand(entry.command);
    if (!cmd) return null;
    commands.push({ tick: entry.tick, command: cmd });
  }

  return {
    version: 1,
    id: obj.id.trim().slice(0, 64),
    createdAt: typeof obj.createdAt === 'string' ? obj.createdAt : new Date().toISOString(),
    mode: obj.mode as GameMode,
    source: obj.source as ReplayLog['source'],
    seed: Math.floor(obj.seed),
    leftRace: obj.leftRace as RaceId,
    rightRace: obj.rightRace as RaceId,
    leftName: typeof obj.leftName === 'string' && obj.leftName.trim() ? obj.leftName.trim().slice(0, 32) : 'Left Commander',
    rightName: typeof obj.rightName === 'string' && obj.rightName.trim() ? obj.rightName.trim().slice(0, 32) : 'Right Commander',
    leftCosmetic: parseCosmeticThemeId(obj.leftCosmetic, 'classic'),
    rightCosmetic: parseCosmeticThemeId(obj.rightCosmetic, 'classic'),
    commands,
    totalTicks: obj.totalTicks,
    winner: obj.winner as Side | null,
    finalChecksum: obj.finalChecksum >>> 0,
  };
}
