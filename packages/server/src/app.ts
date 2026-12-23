import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import cors from 'cors';
import express from 'express';
import { Server } from '@colyseus/core';
import { WebSocketTransport } from '@colyseus/ws-transport';
import {
  DEFAULT_GAME_CONFIG,
  type GameConfig,
  type LiveRoomSummary,
  type RaceId,
} from '@triad-front/shared';
import { LeaderboardStore } from './db.js';
import { BattleRoom } from './rooms/BattleRoom.js';

const VALID_RACES = new Set<RaceId>(['human', 'swarm', 'mech']);

export interface CreateServerOptions {
  store?: LeaderboardStore;
  dbPath?: string;
  config?: GameConfig;
  clientDistDir?: string;
}

export interface RunningTriadServer {
  app: express.Express;
  httpServer: http.Server;
  gameServer: Server;
  store: LeaderboardStore;
  listen: (port?: number, host?: string) => Promise<{ port: number; httpUrl: string; wsUrl: string }>;
  close: () => Promise<void>;
}

export function createTriadServer(options: CreateServerOptions = {}): RunningTriadServer {
  const ownsStore = !options.store;
  const store = options.store ?? new LeaderboardStore(options.dbPath);
  const config = options.config ?? DEFAULT_GAME_CONFIG;
  const liveRooms = new Map<string, LiveRoomSummary>();

  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'triad-front-server' });
  });

  app.get('/api/leaderboard/pvp', (req, res) => {
    const rawLimit = Number(req.query.limit ?? 50);
    const limit = Number.isFinite(rawLimit) ? rawLimit : 50;
    res.json({ entries: store.getPvpLeaderboard(limit) });
  });

  app.get('/api/leaderboard/endless', (req, res) => {
    const rawLimit = Number(req.query.limit ?? 50);
    const limit = Number.isFinite(rawLimit) ? rawLimit : 50;
    res.json({ entries: store.getEndlessLeaderboard(limit) });
  });

  app.post('/api/endless/score', (req, res) => {
    const body = req.body as Record<string, unknown> | undefined;
    if (!body || typeof body !== 'object') {
      res.status(400).json({ ok: false, error: 'Invalid JSON payload.' });
      return;
    }

    const race = body.race;
    if (typeof race !== 'string' || !VALID_RACES.has(race as RaceId)) {
      res.status(400).json({ ok: false, error: 'Invalid race.' });
      return;
    }

    const wavesCleared = Number(body.wavesCleared);
    const score = Number(body.score);
    const survivalSeconds = Number(body.survivalSeconds);
    if (
      !Number.isFinite(wavesCleared) ||
      wavesCleared < 0 ||
      !Number.isFinite(score) ||
      score < 0 ||
      !Number.isFinite(survivalSeconds) ||
      survivalSeconds < 0
    ) {
      res.status(400).json({ ok: false, error: 'Invalid numeric score fields.' });
      return;
    }

    const entry = store.recordEndlessScore({
      playerId: typeof body.playerId === 'string' ? body.playerId : '',
      nickname: typeof body.nickname === 'string' ? body.nickname : 'Commander',
      race: race as RaceId,
      wavesCleared,
      score,
      survivalSeconds,
    });

    res.status(201).json({ ok: true, entry });
  });

  app.get('/api/replays', (req, res) => {
    const rawLimit = Number(req.query.limit ?? 30);
    const limit = Number.isFinite(rawLimit) ? rawLimit : 30;
    res.json({ replays: store.listReplays(limit) });
  });

  app.get('/api/replays/:id', (req, res) => {
    const id = String(req.params.id ?? '').trim();
    if (!id) {
      res.status(400).json({ ok: false, error: 'Missing replay id.' });
      return;
    }
    const replay = store.getReplayById(id);
    if (!replay) {
      res.status(404).json({ ok: false, error: 'Replay not found.' });
      return;
    }
    res.json({ replay });
  });

  app.get('/api/rooms/live', (_req, res) => {
    const rooms = Array.from(liveRooms.values()).filter((r) => r.status === 'active');
    res.json({ rooms });
  });

  if (options.clientDistDir && fs.existsSync(options.clientDistDir)) {
    const clientDistDir = options.clientDistDir;
    app.use(express.static(clientDistDir));
    app.get(/^(?!\/api(?:\/|$))/, (_req, res) => {
      res.sendFile(path.join(clientDistDir, 'index.html'));
    });
  }

  const httpServer = http.createServer(app);
  const gameServer = new Server({
    greet: false,
    transport: new WebSocketTransport({
      server: httpServer,
    }),
  });

  gameServer.define('battle', BattleRoom, { store, config, liveRooms }).filterBy(['roomCode']);

  return {
    app,
    httpServer,
    gameServer,
    store,
    async listen(port = Number(process.env.PORT ?? 3000), host = process.env.HOST ?? '0.0.0.0') {
      await gameServer.listen(port, host);
      const addr = httpServer.address() as AddressInfo | null;
      const boundPort = addr?.port ?? port;
      const displayHost = host === '0.0.0.0' ? '127.0.0.1' : host;
      return {
        port: boundPort,
        httpUrl: `http://${displayHost}:${boundPort}`,
        wsUrl: `ws://${displayHost}:${boundPort}`,
      };
    },
    async close() {
      await gameServer.gracefullyShutdown(false);
      if (ownsStore) {
        store.close();
      }
    },
  };
}
