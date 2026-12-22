import { afterEach, describe, expect, it } from 'vitest';
import type { Client } from '@colyseus/core';
import {
  verifyReplayDeterminism,
  type LiveRoomSummary,
  type PvpRoomMetaMessage,
  type PvpSnapshotMessage,
  type ReplayLog,
} from '@triad-front/shared';
import { createTriadServer, type RunningTriadServer } from '../app.js';
import { LeaderboardStore } from '../db.js';
import { INITIAL_ELO, calculateEloUpdate } from '../elo.js';
import { BattleRoom, normalizeRoomCode, parseClientCommand } from '../rooms/BattleRoom.js';

describe('Phase 5 — Elo Rating Math', () => {
  it('awards +16 / -16 for equal-rated opponents', () => {
    const res = calculateEloUpdate(1000, 1000);
    expect(res.delta).toBe(16);
    expect(res.winnerNew).toBe(1016);
    expect(res.loserNew).toBe(984);
  });

  it('awards larger delta for an upset and smaller delta for a favored win', () => {
    const upset = calculateEloUpdate(900, 1200);
    const favored = calculateEloUpdate(1200, 900);
    expect(upset.delta).toBeGreaterThan(24);
    expect(favored.delta).toBeLessThan(8);
    expect(favored.delta).toBeGreaterThanOrEqual(1);
  });

  it('enforces a minimum Elo floor of 100', () => {
    const res = calculateEloUpdate(105, 105);
    expect(res.loserNew).toBe(100);
  });
});

describe('Phase 5 — SQLite LeaderboardStore', () => {
  const stores: LeaderboardStore[] = [];

  afterEach(() => {
    while (stores.length > 0) {
      stores.pop()?.close();
    }
  });

  it('persists PvP Elo ratings, win/loss counts, and sorts leaderboard descending', () => {
    const store = new LeaderboardStore(':memory:');
    stores.push(store);

    const alice = store.getOrCreatePlayer('p-alice', 'Alice');
    expect(alice.elo).toBe(INITIAL_ELO);

    const match = store.recordPvpMatch({
      roomId: 'room-1',
      left: { playerId: 'p-alice', nickname: 'Alice', race: 'human' },
      right: { playerId: 'p-bob', nickname: 'Bob', race: 'swarm' },
      winnerSide: 'left',
      durationSeconds: 185.5,
    });

    expect(match.delta).toBe(16);
    expect(match.leftElo).toBe(1016);
    expect(match.rightElo).toBe(984);

    const board = store.getPvpLeaderboard(10);
    expect(board).toHaveLength(2);
    expect(board[0]?.nickname).toBe('Alice');
    expect(board[0]?.wins).toBe(1);
    expect(board[0]?.losses).toBe(0);
    expect(board[1]?.nickname).toBe('Bob');
    expect(board[1]?.wins).toBe(0);
    expect(board[1]?.losses).toBe(1);
  });

  it('persists and ranks Endless survival scores by score then waves cleared', () => {
    const store = new LeaderboardStore(':memory:');
    stores.push(store);

    store.recordEndlessScore({
      playerId: 'p-1',
      nickname: 'Rookie',
      race: 'human',
      wavesCleared: 4,
      score: 450,
      survivalSeconds: 160,
    });
    store.recordEndlessScore({
      playerId: 'p-2',
      nickname: 'Ace',
      race: 'mech',
      wavesCleared: 12,
      score: 2150,
      survivalSeconds: 510,
    });

    const board = store.getEndlessLeaderboard(10);
    expect(board).toHaveLength(2);
    expect(board[0]?.nickname).toBe('Ace');
    expect(board[0]?.score).toBe(2150);
    expect(board[1]?.nickname).toBe('Rookie');
  });
});

describe('Phase 5 — Command & Room Code Validation', () => {
  it('normalizes room codes and strips unsafe characters', () => {
    expect(normalizeRoomCode(' duel-42! ')).toBe('DUEL42');
    expect(normalizeRoomCode('')).toBe('');
    expect(normalizeRoomCode(undefined)).toBe('');
  });

  it('enforces authoritative side and rejects malformed command payloads', () => {
    const cmd = parseClientCommand({ type: 'build', buildingType: 'melee', side: 'left' }, 'right');
    expect(cmd).toEqual({ type: 'build', side: 'right', buildingType: 'melee' });

    expect(parseClientCommand({ type: 'build', buildingType: 'invalid' }, 'left')).toBeNull();
    expect(parseClientCommand({ type: 'sell', buildingId: 'abc' }, 'left')).toBeNull();
    expect(parseClientCommand(null, 'left')).toBeNull();
  });
});

describe('Phase 5 — BattleRoom Authoritative Lifecycle & REST API', () => {
  const servers: RunningTriadServer[] = [];

  afterEach(async () => {
    while (servers.length > 0) {
      const s = servers.pop();
      if (s) await s.close();
    }
  });

  it('serves health, Endless score submission, and leaderboard REST endpoints', async () => {
    const server = createTriadServer({ dbPath: ':memory:' });
    servers.push(server);
    const { httpUrl } = await server.listen(0);

    const healthRes = await fetch(`${httpUrl}/api/health`);
    expect(healthRes.status).toBe(200);
    expect(await healthRes.json()).toEqual({ ok: true, service: 'triad-front-server' });

    const postRes = await fetch(`${httpUrl}/api/endless/score`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        playerId: 'cmd-endless-1',
        nickname: 'Sentinel',
        race: 'mech',
        wavesCleared: 9,
        score: 1420,
        survivalSeconds: 380,
      }),
    });
    expect(postRes.status).toBe(201);

    const badRes = await fetch(`${httpUrl}/api/endless/score`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ race: 'invalid', score: -5 }),
    });
    expect(badRes.status).toBe(400);

    const endlessRes = await fetch(`${httpUrl}/api/leaderboard/endless`);
    const endlessJson = (await endlessRes.json()) as { entries: Array<{ nickname: string; score: number }> };
    expect(endlessJson.entries).toHaveLength(1);
    expect(endlessJson.entries[0]?.nickname).toBe('Sentinel');
    expect(endlessJson.entries[0]?.score).toBe(1420);
  });

  it('runs authoritative 2-player BattleRoom match, validates side commands, and updates SQLite Elo on finish', () => {
    const store = new LeaderboardStore(':memory:');
    const room = new BattleRoom();
    const sentMessages = new Map<string, Array<{ type: string; payload: unknown }>>();
    const broadcasts: Array<{ type: string; payload: unknown }> = [];
    const handlers = new Map<string, (client: Client, payload?: unknown) => void>();

    const makeMockClient = (sessionId: string): Client => {
      sentMessages.set(sessionId, []);
      return {
        sessionId,
        send(type: string, payload: unknown) {
          sentMessages.get(sessionId)?.push({ type, payload });
        },
        leave() {},
      } as unknown as Client;
    };

    const mockClients: Client[] = [];
    Object.defineProperty(room, 'roomId', { value: 'test-room-1', configurable: true });
    Object.defineProperty(room, 'clients', { get: () => mockClients, configurable: true });
    room.setMetadata = async () => {};
    room.lock = async () => {};
    room.setPrivate = async () => {};
    room.setSimulationInterval = () => {};
    room.onMessage = ((type: string, cb: (client: Client, payload?: unknown) => void) => {
      handlers.set(type, cb);
      return () => {};
    }) as typeof room.onMessage;
    room.broadcast = ((type: string, payload: unknown) => {
      broadcasts.push({ type, payload });
    }) as typeof room.broadcast;

    room.onCreate({ store, roomCode: 'DUEL1' });

    const c1 = makeMockClient('sess-1');
    const c2 = makeMockClient('sess-2');
    mockClients.push(c1);
    room.onJoin(c1, { playerId: 'p-alpha', nickname: 'Alpha', race: 'human', roomCode: 'DUEL1' });

    const c1WaitMeta = sentMessages.get('sess-1')?.find((m) => m.type === 'room_meta')
      ?.payload as PvpRoomMetaMessage;
    expect(c1WaitMeta.status).toBe('waiting');
    expect(c1WaitMeta.yourSide).toBe('left');
    expect(c1WaitMeta.roomCode).toBe('DUEL1');

    mockClients.push(c2);
    room.onJoin(c2, { playerId: 'p-beta', nickname: 'Beta', race: 'mech', roomCode: 'DUEL1' });

    const c2ActiveMeta = sentMessages.get('sess-2')?.find((m) => m.type === 'room_meta')
      ?.payload as PvpRoomMetaMessage;
    expect(c2ActiveMeta.status).toBe('active');
    expect(c2ActiveMeta.yourSide).toBe('right');
    expect(broadcasts.some((b) => b.type === 'state_snapshot')).toBe(true);

    // Client 2 sends build command (even if trying to spoof side: 'left', server forces 'right')
    handlers.get('command')?.(c2, { type: 'build', buildingType: 'melee', side: 'left' });
    // Trigger forfeit from Client 2 -> Client 1 (left) wins
    handlers.get('forfeit')?.(c2);

    const lastSnapshot = [...broadcasts]
      .reverse()
      .find((b) => b.type === 'state_snapshot')?.payload as PvpSnapshotMessage;
    expect(lastSnapshot.state.players.right.buildings).toHaveLength(1);
    expect(lastSnapshot.state.players.left.buildings).toHaveLength(0);
    expect(lastSnapshot.state.winner).toBe('left');

    const finalMeta = [...(sentMessages.get('sess-1') ?? [])]
      .reverse()
      .find((m) => m.type === 'room_meta')?.payload as PvpRoomMetaMessage;
    expect(finalMeta.status).toBe('finished');
    expect(finalMeta.eloResult?.winnerSide).toBe('left');
    expect(finalMeta.eloResult?.leftElo).toBe(1016);
    expect(finalMeta.eloResult?.rightElo).toBe(984);

    const board = store.getPvpLeaderboard(10);
    expect(board[0]?.nickname).toBe('Alpha');
    expect(board[0]?.elo).toBe(1016);
    expect(board[1]?.nickname).toBe('Beta');
    expect(board[1]?.elo).toBe(984);

    // Replay should be persisted automatically in SQLite
    expect(finalMeta.replayId).toBeTruthy();
    const savedReplay = store.getReplayById(finalMeta.replayId!);
    expect(savedReplay).not.toBeNull();
    expect(savedReplay?.commands).toHaveLength(1);
    expect(savedReplay?.commands[0]?.command).toEqual({
      type: 'build',
      side: 'right',
      buildingType: 'melee',
    });

    store.close();
  });

  it('supports live spectators without affecting match state and serves replay REST APIs', async () => {
    const server = createTriadServer({ dbPath: ':memory:' });
    servers.push(server);
    const { httpUrl } = await server.listen(0);

    const liveRooms = new Map<string, LiveRoomSummary>();
    const room = new BattleRoom();
    const sentMessages = new Map<string, Array<{ type: string; payload: unknown }>>();
    const handlers = new Map<string, (client: Client, payload?: unknown) => void>();
    const mockClients: Client[] = [];

    const makeMockClient = (sessionId: string): Client => {
      sentMessages.set(sessionId, []);
      return {
        sessionId,
        send(type: string, payload: unknown) {
          sentMessages.get(sessionId)?.push({ type, payload });
        },
        leave() {},
      } as unknown as Client;
    };

    Object.defineProperty(room, 'roomId', { value: 'spec-room-1', configurable: true });
    Object.defineProperty(room, 'clients', { get: () => mockClients, configurable: true });
    room.setMetadata = async () => {};
    room.setPrivate = async () => {};
    room.setSimulationInterval = () => {};
    room.onMessage = ((type: string, cb: (client: Client, payload?: unknown) => void) => {
      handlers.set(type, cb);
      return () => {};
    }) as typeof room.onMessage;
    room.broadcast = (() => {}) as typeof room.broadcast;

    room.onCreate({ store: server.store, roomCode: 'SPEC99', liveRooms });

    const p1 = makeMockClient('p1');
    const p2 = makeMockClient('p2');
    const spec = makeMockClient('spec1');
    mockClients.push(p1, p2);
    room.onJoin(p1, { playerId: 'p1', nickname: 'LeftOne', race: 'human', cosmetic: 'royal_gold' });
    room.onJoin(p2, { playerId: 'p2', nickname: 'RightTwo', race: 'swarm', cosmetic: 'emerald_jade' });

    // Join spectator mid-match
    mockClients.push(spec);
    room.onJoin(spec, { spectate: true });

    const specMeta = [...(sentMessages.get('spec1') ?? [])]
      .reverse()
      .find((m) => m.type === 'room_meta')?.payload as PvpRoomMetaMessage;
    expect(specMeta.yourSide).toBe('spectator');
    expect(specMeta.spectatorCount).toBe(1);
    expect(sentMessages.get('spec1')?.some((m) => m.type === 'state_snapshot')).toBe(true);
    expect(liveRooms.get('spec-room-1')?.spectatorCount).toBe(1);

    // Spectator command must be rejected
    handlers.get('command')?.(spec, { type: 'build', buildingType: 'melee' });
    const specReject = sentMessages.get('spec1')?.find((m) => m.type === 'command_result')
      ?.payload as { ok: boolean; reason: string };
    expect(specReject.ok).toBe(false);

    // Spectator leaving must not end the match
    room.onLeave(spec);
    expect(liveRooms.get('spec-room-1')?.status).toBe('active');
    expect(liveRooms.get('spec-room-1')?.spectatorCount).toBe(0);

    // Player 1 builds, then Player 2 forfeits so replay is saved
    handlers.get('command')?.(p1, { type: 'build', buildingType: 'melee' });
    handlers.get('forfeit')?.(p2);

    const listRes = await fetch(`${httpUrl}/api/replays`);
    expect(listRes.status).toBe(200);
    const listJson = (await listRes.json()) as { replays: Array<{ id: string; leftName: string }> };
    expect(listJson.replays).toHaveLength(1);
    expect(listJson.replays[0]?.leftName).toBe('LeftOne');

    const detailRes = await fetch(`${httpUrl}/api/replays/${listJson.replays[0]!.id}`);
    expect(detailRes.status).toBe(200);
    const detailJson = (await detailRes.json()) as { replay: ReplayLog };
    expect(detailJson.replay.leftCosmetic).toBe('royal_gold');
    expect(detailJson.replay.rightCosmetic).toBe('emerald_jade');
    // Note: forfeit sets winner without ticking further; verify replay commands are intact
    expect(detailJson.replay.commands).toHaveLength(1);
    expect(typeof verifyReplayDeterminism(detailJson.replay).actualChecksum).toBe('number');
  });
});
