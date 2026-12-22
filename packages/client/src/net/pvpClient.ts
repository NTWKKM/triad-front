import { Client, type Room } from 'colyseus.js';
import {
  parseCosmeticThemeId,
  parseReplayLog,
  type ClientCommandPayload,
  type CosmeticThemeId,
  type EndlessLeaderboardEntry,
  type LiveRoomSummary,
  type PvpJoinOptions,
  type PvpLeaderboardEntry,
  type PvpRoomMetaMessage,
  type PvpSnapshotMessage,
  type ReplayLog,
  type ReplaySummary,
  type SubmitEndlessScorePayload,
} from '@triad-front/shared';

const PLAYER_ID_KEY = 'triad-front:playerId';
const NICKNAME_KEY = 'triad-front:nickname';
const COSMETIC_KEY = 'triad-front:cosmetic';
const REPLAYS_KEY = 'triad-front:replays';
const ENDLESS_SCORES_KEY = 'triad-front:endlessScores';
const SERVER_URL_KEY = 'triad-front:serverUrl';
const MAX_LOCAL_REPLAYS = 15;
const MAX_LOCAL_ENDLESS_SCORES = 50;

export function getServerHttpUrl(): string {
  try {
    const params = new URLSearchParams(window.location.search);
    const fromQuery = params.get('server')?.trim();
    if (fromQuery && /^https?:\/\//i.test(fromQuery)) {
      const normalized = fromQuery.replace(/\/+$/, '');
      localStorage.setItem(SERVER_URL_KEY, normalized);
      return normalized;
    }
    const stored = localStorage.getItem(SERVER_URL_KEY)?.trim();
    if (stored && /^https?:\/\//i.test(stored)) {
      return stored.replace(/\/+$/, '');
    }
  } catch {
    // Ignore URL/storage access errors
  }
  const envUrl = (import.meta.env.VITE_SERVER_URL as string | undefined)?.trim();
  if (envUrl) return envUrl.replace(/\/+$/, '');
  return 'http://127.0.0.1:2567';
}

export function saveServerHttpUrl(raw: string): string {
  const cleaned = raw.trim().replace(/\/+$/, '');
  try {
    if (!cleaned) {
      localStorage.removeItem(SERVER_URL_KEY);
    } else if (/^https?:\/\//i.test(cleaned)) {
      localStorage.setItem(SERVER_URL_KEY, cleaned);
    }
  } catch {
    // Ignore storage errors
  }
  return getServerHttpUrl();
}

export function getServerWsUrl(): string {
  const httpUrl = getServerHttpUrl();
  if (httpUrl.startsWith('https://')) return httpUrl.replace(/^https:\/\//, 'wss://');
  if (httpUrl.startsWith('http://')) return httpUrl.replace(/^http:\/\//, 'ws://');
  return httpUrl;
}

export function getOrCreatePlayerIdentity(): { playerId: string; nickname: string } {
  try {
    let playerId = localStorage.getItem(PLAYER_ID_KEY);
    if (!playerId) {
      const rand = Math.random().toString(36).slice(2, 10);
      playerId = `cmd-${Date.now().toString(36)}-${rand}`;
      localStorage.setItem(PLAYER_ID_KEY, playerId);
    }
    const nickname = localStorage.getItem(NICKNAME_KEY) || 'Commander';
    return { playerId, nickname };
  } catch {
    return { playerId: `cmd-${Math.random().toString(36).slice(2, 10)}`, nickname: 'Commander' };
  }
}

export function savePlayerNickname(nickname: string): string {
  const cleaned = nickname.trim().replace(/\s+/g, ' ').slice(0, 24) || 'Commander';
  try {
    localStorage.setItem(NICKNAME_KEY, cleaned);
  } catch {
    // Ignore storage errors in restricted environments
  }
  return cleaned;
}

export function getSavedCosmetic(): CosmeticThemeId {
  try {
    return parseCosmeticThemeId(localStorage.getItem(COSMETIC_KEY), 'classic');
  } catch {
    return 'classic';
  }
}

export function saveCosmetic(themeId: CosmeticThemeId): CosmeticThemeId {
  const safe = parseCosmeticThemeId(themeId, 'classic');
  try {
    localStorage.setItem(COSMETIC_KEY, safe);
  } catch {
    // Ignore storage errors
  }
  return safe;
}

export function loadLocalReplays(): ReplayLog[] {
  try {
    const raw = localStorage.getItem(REPLAYS_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr)) return [];
    const parsed: ReplayLog[] = [];
    for (const item of arr) {
      const log = parseReplayLog(item);
      if (log) parsed.push(log);
    }
    return parsed;
  } catch {
    return [];
  }
}

export function saveLocalReplay(log: ReplayLog): void {
  try {
    const existing = loadLocalReplays().filter((item) => item.id !== log.id);
    const next = [log, ...existing].slice(0, MAX_LOCAL_REPLAYS);
    localStorage.setItem(REPLAYS_KEY, JSON.stringify(next));
  } catch {
    // Ignore quota errors
  }
}

export function deleteLocalReplay(id: string): void {
  try {
    const next = loadLocalReplays().filter((item) => item.id !== id);
    localStorage.setItem(REPLAYS_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
}

export function downloadReplayJson(log: ReplayLog): void {
  const blob = new Blob([JSON.stringify(log, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `triad-front-replay-${log.id}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export interface PvpClientHandlers {
  onRoomMeta: (meta: PvpRoomMetaMessage) => void;
  onSnapshot: (snapshot: PvpSnapshotMessage) => void;
  onCommandRejected?: (reason: string) => void;
  onDisconnected: (code: number) => void;
}

export class PvpNetworkClient {
  private client: Client | null = null;
  private room: Room | null = null;

  private bindRoomHandlers(room: Room, handlers: PvpClientHandlers): void {
    this.room = room;
    room.onMessage('room_meta', (meta: PvpRoomMetaMessage) => {
      handlers.onRoomMeta(meta);
    });
    room.onMessage('state_snapshot', (snapshot: PvpSnapshotMessage) => {
      handlers.onSnapshot(snapshot);
    });
    room.onMessage('command_result', (res: { ok?: boolean; reason?: string }) => {
      if (!res?.ok && res?.reason) {
        handlers.onCommandRejected?.(res.reason);
      }
    });
    room.onLeave((code: number) => {
      if (this.room === room) {
        this.room = null;
      }
      handlers.onDisconnected(code);
    });
  }

  public async connect(options: PvpJoinOptions, handlers: PvpClientHandlers): Promise<void> {
    await this.disconnect();
    this.client = new Client(getServerWsUrl());
    const room = await this.client.joinOrCreate('battle', {
      playerId: options.playerId,
      nickname: options.nickname,
      race: options.race,
      roomCode: options.roomCode ?? '',
      spectate: options.spectate ?? false,
      cosmetic: options.cosmetic ?? 'classic',
    });
    this.bindRoomHandlers(room, handlers);
  }

  public async spectateByRoomId(roomId: string, handlers: PvpClientHandlers): Promise<void> {
    await this.disconnect();
    this.client = new Client(getServerWsUrl());
    const room = await this.client.joinById(roomId, { spectate: true });
    this.bindRoomHandlers(room, handlers);
  }

  public sendCommand(payload: ClientCommandPayload): boolean {
    if (!this.room) return false;
    this.room.send('command', payload);
    return true;
  }

  public sendForfeit(): void {
    this.room?.send('forfeit');
  }

  public async disconnect(): Promise<void> {
    const active = this.room;
    this.room = null;
    if (active) {
      try {
        await active.leave();
      } catch {
        // Ignore leave errors when socket is already closed
      }
    }
  }
}

export async function fetchPvpLeaderboard(limit = 25): Promise<PvpLeaderboardEntry[]> {
  const res = await fetch(`${getServerHttpUrl()}/api/leaderboard/pvp?limit=${limit}`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = (await res.json()) as { entries?: PvpLeaderboardEntry[] };
  return data.entries ?? [];
}

export function loadLocalEndlessScores(limit = 25): EndlessLeaderboardEntry[] {
  try {
    const raw = localStorage.getItem(ENDLESS_SCORES_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr)) return [];
    const valid: EndlessLeaderboardEntry[] = [];
    for (const item of arr) {
      if (
        item &&
        typeof item === 'object' &&
        typeof item.id === 'number' &&
        typeof item.playerId === 'string' &&
        typeof item.nickname === 'string' &&
        (item.race === 'human' || item.race === 'swarm' || item.race === 'mech') &&
        typeof item.wavesCleared === 'number' &&
        typeof item.score === 'number' &&
        typeof item.survivalSeconds === 'number' &&
        typeof item.createdAt === 'string'
      ) {
        valid.push(item as EndlessLeaderboardEntry);
      }
    }
    valid.sort((a, b) => b.score - a.score || b.wavesCleared - a.wavesCleared);
    return valid.slice(0, limit);
  } catch {
    return [];
  }
}

export function saveLocalEndlessScore(payload: SubmitEndlessScorePayload): void {
  try {
    const existing = loadLocalEndlessScores(MAX_LOCAL_ENDLESS_SCORES);
    const entry: EndlessLeaderboardEntry = {
      id: Date.now(),
      playerId: payload.playerId,
      nickname: payload.nickname,
      race: payload.race,
      wavesCleared: payload.wavesCleared,
      score: payload.score,
      survivalSeconds: payload.survivalSeconds,
      createdAt: new Date().toISOString(),
    };
    const next = [entry, ...existing]
      .sort((a, b) => b.score - a.score || b.wavesCleared - a.wavesCleared)
      .slice(0, MAX_LOCAL_ENDLESS_SCORES);
    localStorage.setItem(ENDLESS_SCORES_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
}

export async function fetchEndlessLeaderboard(limit = 25): Promise<EndlessLeaderboardEntry[]> {
  try {
    const res = await fetch(`${getServerHttpUrl()}/api/leaderboard/endless?limit=${limit}`);
    if (res.ok) {
      const data = (await res.json()) as { entries?: EndlessLeaderboardEntry[] };
      return data.entries ?? [];
    }
  } catch {
    // Fall back to localStorage when offline or playing on GitHub Pages
  }
  return loadLocalEndlessScores(limit);
}

export async function fetchLiveRooms(): Promise<LiveRoomSummary[]> {
  const res = await fetch(`${getServerHttpUrl()}/api/rooms/live`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = (await res.json()) as { rooms?: LiveRoomSummary[] };
  return data.rooms ?? [];
}

export async function fetchServerReplays(limit = 20): Promise<ReplaySummary[]> {
  const res = await fetch(`${getServerHttpUrl()}/api/replays?limit=${limit}`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = (await res.json()) as { replays?: ReplaySummary[] };
  return data.replays ?? [];
}

export async function fetchServerReplayById(id: string): Promise<ReplayLog | null> {
  const res = await fetch(`${getServerHttpUrl()}/api/replays/${encodeURIComponent(id)}`);
  if (!res.ok) return null;
  const data = (await res.json()) as { replay?: unknown };
  return parseReplayLog(data.replay);
}

export async function submitEndlessScore(payload: SubmitEndlessScorePayload): Promise<boolean> {
  saveLocalEndlessScore(payload);
  try {
    const res = await fetch(`${getServerHttpUrl()}/api/endless/score`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return res.ok;
  } catch {
    return true;
  }
}
