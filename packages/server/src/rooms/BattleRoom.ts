import { Room, type Client } from '@colyseus/core';
import {
  DEFAULT_GAME_CONFIG,
  ReplayRecorder,
  applyCommand,
  createGameState,
  parseCosmeticThemeId,
  stepSimulation,
  type BuildingType,
  type CosmeticThemeId,
  type GameConfig,
  type GameState,
  type LiveRoomSummary,
  type PvpEloSummary,
  type PvpPlayerMeta,
  type PvpRoomMetaMessage,
  type PvpSnapshotMessage,
  type RaceId,
  type Side,
  type SimCommand,
  type SimEvent,
} from '@triad-front/shared';
import { LeaderboardStore, sanitizeNickname, sanitizePlayerId } from '../db.js';

const VALID_RACES = new Set<RaceId>(['human', 'swarm', 'mech']);
const VALID_BUILDINGS = new Set<BuildingType>([
  'melee',
  'ranged',
  'tank',
  'siege',
  'tower',
  'special',
  'mine',
]);

export interface BattleRoomCreateOptions {
  store: LeaderboardStore;
  config?: GameConfig;
  roomCode?: string;
  liveRooms?: Map<string, LiveRoomSummary>;
}

export interface BattleRoomClientOptions {
  playerId?: string;
  nickname?: string;
  race?: RaceId;
  roomCode?: string;
  spectate?: boolean;
  cosmetic?: CosmeticThemeId;
}

export function normalizeRoomCode(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 12);
}

export function parseRaceId(raw: unknown): RaceId {
  if (typeof raw === 'string' && VALID_RACES.has(raw as RaceId)) {
    return raw as RaceId;
  }
  return 'human';
}

export function parseClientCommand(raw: unknown, side: Side): SimCommand | null {
  if (!raw || typeof raw !== 'object') return null;
  const payload = raw as Record<string, unknown>;
  switch (payload.type) {
    case 'build':
      if (
        typeof payload.buildingType === 'string' &&
        VALID_BUILDINGS.has(payload.buildingType as BuildingType)
      ) {
        return {
          type: 'build',
          side,
          buildingType: payload.buildingType as BuildingType,
        };
      }
      return null;
    case 'sell':
      if (typeof payload.buildingId === 'number' && Number.isInteger(payload.buildingId)) {
        return {
          type: 'sell',
          side,
          buildingId: payload.buildingId,
        };
      }
      return null;
    case 'upgrade_tech':
      return { type: 'upgrade_tech', side };
    case 'upgrade_building':
      if (typeof payload.buildingId === 'number' && Number.isInteger(payload.buildingId)) {
        return {
          type: 'upgrade_building',
          side,
          buildingId: payload.buildingId,
        };
      }
      return null;
    case 'choose_power_card':
      if (typeof payload.cardId === 'string' && payload.cardId.trim().length > 0) {
        return {
          type: 'choose_power_card',
          side,
          cardId: payload.cardId.trim(),
        };
      }
      return null;
    case 'cast_ultimate':
      return { type: 'cast_ultimate', side };
    default:
      return null;
  }
}

interface SeatRecord {
  sessionId: string;
  meta: PvpPlayerMeta;
}

export class BattleRoom extends Room {
  public maxClients = 12;

  private store!: LeaderboardStore;
  private config: GameConfig = DEFAULT_GAME_CONFIG;
  private liveRooms?: Map<string, LiveRoomSummary>;
  private roomCode = '';
  private status: 'waiting' | 'active' | 'finished' = 'waiting';
  private seats: Partial<Record<Side, SeatRecord>> = {};
  private sessionToSide = new Map<string, Side>();
  private spectators = new Set<string>();
  private simState: GameState | null = null;
  private recorder: ReplayRecorder | null = null;
  private lastReplayId?: string;
  private pendingEvents: SimEvent[] = [];
  private eloResult?: PvpEloSummary;

  public onCreate(options: BattleRoomCreateOptions): void {
    this.store = options.store;
    this.config = options.config ?? DEFAULT_GAME_CONFIG;
    this.liveRooms = options.liveRooms;
    this.roomCode = normalizeRoomCode(options.roomCode);

    void this.setMetadata({ roomCode: this.roomCode });
    this.syncLiveRegistry();

    this.onMessage('command', (client, payload) => {
      this.handleCommand(client, payload);
    });

    this.onMessage('forfeit', (client) => {
      this.handleForfeit(client);
    });
  }

  public onJoin(client: Client, options: BattleRoomClientOptions = {}): void {
    if (options.spectate) {
      this.spectators.add(client.sessionId);
      this.syncLiveRegistry();
      this.broadcastRoomMeta();
      if (this.simState) {
        const snapshot: PvpSnapshotMessage = {
          state: this.simState,
          events: [],
        };
        client.send('state_snapshot', snapshot);
      }
      return;
    }

    if (this.status !== 'waiting') {
      client.leave(4000, 'Match already in progress');
      return;
    }

    const side: Side | null = !this.seats.left ? 'left' : !this.seats.right ? 'right' : null;
    if (!side) {
      client.leave(4000, 'Room is full');
      return;
    }

    const nickname = sanitizeNickname(options.nickname, side === 'left' ? 'Commander L' : 'Commander R');
    const playerId = sanitizePlayerId(options.playerId, nickname);
    const race = parseRaceId(options.race);
    const cosmetic = parseCosmeticThemeId(options.cosmetic, 'classic');
    const playerRow = this.store.getOrCreatePlayer(playerId, nickname);

    this.seats[side] = {
      sessionId: client.sessionId,
      meta: {
        side,
        playerId: playerRow.playerId,
        nickname: playerRow.nickname,
        race,
        elo: playerRow.elo,
        connected: true,
        cosmetic,
      },
    };
    this.sessionToSide.set(client.sessionId, side);
    this.syncLiveRegistry();

    if (this.seats.left && this.seats.right && this.status === 'waiting') {
      this.startMatch();
    } else {
      this.broadcastRoomMeta();
    }
  }

  public onLeave(client: Client): void {
    if (this.spectators.has(client.sessionId)) {
      this.spectators.delete(client.sessionId);
      this.syncLiveRegistry();
      this.broadcastRoomMeta();
      return;
    }

    const side = this.sessionToSide.get(client.sessionId);
    if (!side) return;
    this.sessionToSide.delete(client.sessionId);

    const seat = this.seats[side];
    if (seat) {
      seat.meta.connected = false;
    }

    if (this.status === 'waiting') {
      delete this.seats[side];
      this.syncLiveRegistry();
      this.broadcastRoomMeta();
      return;
    }

    if (this.status === 'active') {
      const winnerSide: Side = side === 'left' ? 'right' : 'left';
      if (this.simState && !this.simState.winner) {
        this.simState.winner = winnerSide;
        this.pendingEvents.push({ type: 'victory', winner: winnerSide });
      }
      this.finishMatch(winnerSide);
    }
  }

  public onDispose(): void {
    this.setSimulationInterval(undefined);
    this.liveRooms?.delete(this.roomId);
  }

  private startMatch(): void {
    if (!this.seats.left || !this.seats.right) return;
    this.status = 'active';
    void this.setPrivate(true);

    const seed = Math.floor((Date.now() + Math.random() * 100_000) % 2_147_483_647) || 1;
    this.simState = createGameState({
      mode: 'skirmish',
      seed,
      config: this.config,
      leftRace: this.seats.left.meta.race,
      rightRace: this.seats.right.meta.race,
    });
    this.recorder = new ReplayRecorder({
      mode: 'skirmish',
      source: 'pvp',
      seed,
      leftRace: this.seats.left.meta.race,
      rightRace: this.seats.right.meta.race,
      leftName: this.seats.left.meta.nickname,
      rightName: this.seats.right.meta.nickname,
      leftCosmetic: this.seats.left.meta.cosmetic,
      rightCosmetic: this.seats.right.meta.cosmetic,
    });
    this.lastReplayId = undefined;
    this.pendingEvents = [];

    this.syncLiveRegistry();
    this.broadcastRoomMeta();
    this.broadcastSnapshot([]);

    const tickMs = Math.round(1000 / this.config.simulation.tickRate);
    this.setSimulationInterval(() => {
      this.tickSimulation();
    }, tickMs);
  }

  private handleCommand(client: Client, rawPayload: unknown): void {
    if (this.status !== 'active' || !this.simState || this.simState.winner) {
      client.send('command_result', { ok: false, reason: 'Match is not active.' });
      return;
    }

    const side = this.sessionToSide.get(client.sessionId);
    if (!side) {
      client.send('command_result', { ok: false, reason: 'Spectators cannot issue commands.' });
      return;
    }

    const command = parseClientCommand(rawPayload, side);
    if (!command) {
      client.send('command_result', { ok: false, reason: 'Invalid command payload.' });
      return;
    }

    const result = applyCommand(this.simState, command, this.config);
    if (!result.ok) {
      client.send('command_result', { ok: false, reason: result.reason ?? 'Command rejected.' });
      return;
    }

    this.recorder?.recordCommand(this.simState.tick, command);

    if (result.events && result.events.length > 0) {
      this.pendingEvents.push(...result.events);
    }
  }

  private handleForfeit(client: Client): void {
    if (this.status !== 'active' || !this.simState || this.simState.winner) return;
    const side = this.sessionToSide.get(client.sessionId);
    if (!side) return;
    const winnerSide: Side = side === 'left' ? 'right' : 'left';
    this.simState.winner = winnerSide;
    this.pendingEvents.push({ type: 'victory', winner: winnerSide });
    this.finishMatch(winnerSide);
  }

  private tickSimulation(): void {
    if (this.status !== 'active' || !this.simState) return;

    const stepEvents = stepSimulation(this.simState, this.config);
    const events =
      this.pendingEvents.length > 0 ? [...this.pendingEvents, ...stepEvents] : stepEvents;
    this.pendingEvents = [];

    this.broadcastSnapshot(events);

    if (this.simState.winner) {
      this.finishMatch(this.simState.winner);
    }
  }

  private finishMatch(winnerSide: Side): void {
    if (this.status === 'finished') return;
    this.status = 'finished';
    this.setSimulationInterval(undefined);

    const leftSeat = this.seats.left;
    const rightSeat = this.seats.right;
    if (leftSeat && rightSeat) {
      const result = this.store.recordPvpMatch({
        roomId: this.roomId,
        left: {
          playerId: leftSeat.meta.playerId,
          nickname: leftSeat.meta.nickname,
          race: leftSeat.meta.race,
        },
        right: {
          playerId: rightSeat.meta.playerId,
          nickname: rightSeat.meta.nickname,
          race: rightSeat.meta.race,
        },
        winnerSide,
        durationSeconds: this.simState?.elapsedSeconds ?? 0,
      });

      leftSeat.meta.elo = result.leftElo;
      rightSeat.meta.elo = result.rightElo;
      this.eloResult = {
        leftElo: result.leftElo,
        rightElo: result.rightElo,
        delta: result.delta,
        winnerSide,
      };
    }

    if (this.recorder && this.simState) {
      const replayLog = this.recorder.finalize(this.simState);
      this.store.saveReplay(replayLog, this.roomId);
      this.lastReplayId = replayLog.id;
    }

    this.syncLiveRegistry();

    if (this.simState) {
      const flushEvents = this.pendingEvents;
      this.pendingEvents = [];
      this.broadcastSnapshot(flushEvents);
    }
    this.broadcastRoomMeta();
  }

  private syncLiveRegistry(): void {
    if (!this.liveRooms) return;
    if (this.status === 'finished') {
      this.liveRooms.delete(this.roomId);
      return;
    }
    this.liveRooms.set(this.roomId, {
      roomId: this.roomId,
      roomCode: this.roomCode || null,
      status: this.status,
      left: this.seats.left
        ? {
            nickname: this.seats.left.meta.nickname,
            race: this.seats.left.meta.race,
            elo: this.seats.left.meta.elo,
          }
        : undefined,
      right: this.seats.right
        ? {
            nickname: this.seats.right.meta.nickname,
            race: this.seats.right.meta.race,
            elo: this.seats.right.meta.elo,
          }
        : undefined,
      spectatorCount: this.spectators.size,
    });
  }

  private broadcastSnapshot(events: SimEvent[]): void {
    if (!this.simState) return;
    const msg: PvpSnapshotMessage = {
      state: this.simState,
      events,
    };
    this.broadcast('state_snapshot', msg);
  }

  private broadcastRoomMeta(): void {
    const players: Partial<Record<Side, PvpPlayerMeta>> = {};
    if (this.seats.left) players.left = { ...this.seats.left.meta };
    if (this.seats.right) players.right = { ...this.seats.right.meta };

    for (const client of this.clients) {
      const yourSide = this.sessionToSide.get(client.sessionId) ??
        (this.spectators.has(client.sessionId) ? 'spectator' : undefined);
      if (!yourSide) continue;
      const msg: PvpRoomMetaMessage = {
        roomId: this.roomId,
        roomCode: this.roomCode || null,
        status: this.status,
        yourSide,
        players,
        spectatorCount: this.spectators.size,
        replayId: this.lastReplayId,
        eloResult: this.eloResult,
      };
      client.send('room_meta', msg);
    }
  }
}
