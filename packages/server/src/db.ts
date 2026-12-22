import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  parseReplayLog,
  type RaceId,
  type ReplayLog,
  type ReplaySummary,
  type Side,
} from '@triad-front/shared';
import { INITIAL_ELO, calculateEloUpdate } from './elo.js';

export interface PvpPlayerRow {
  playerId: string;
  nickname: string;
  elo: number;
  wins: number;
  losses: number;
  updatedAt: string;
}

export interface EndlessScoreRow {
  id: number;
  playerId: string;
  nickname: string;
  race: RaceId;
  wavesCleared: number;
  score: number;
  survivalSeconds: number;
  createdAt: string;
}

export interface RecordPvpMatchInput {
  roomId: string;
  left: { playerId: string; nickname: string; race: RaceId };
  right: { playerId: string; nickname: string; race: RaceId };
  winnerSide: Side;
  durationSeconds: number;
}

export interface RecordPvpMatchResult {
  leftElo: number;
  rightElo: number;
  delta: number;
  winnerElo: number;
  loserElo: number;
}

export interface RecordEndlessScoreInput {
  playerId: string;
  nickname: string;
  race: RaceId;
  wavesCleared: number;
  score: number;
  survivalSeconds: number;
}

export function sanitizeNickname(raw: unknown, fallback = 'Commander'): string {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw.trim().replace(/\s+/g, ' ').slice(0, 24);
  return cleaned.length > 0 ? cleaned : fallback;
}

export function sanitizePlayerId(raw: unknown, fallbackNickname = 'Commander'): string {
  if (typeof raw === 'string') {
    const cleaned = raw.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48);
    if (cleaned.length > 0) return cleaned;
  }
  const slug = fallbackNickname
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  return slug.length > 0 ? `player-${slug}` : 'player-anon';
}

export class LeaderboardStore {
  private readonly db: DatabaseSync;

  constructor(dbPath = path.resolve(process.cwd(), 'data', 'triad-front.sqlite')) {
    if (dbPath !== ':memory:') {
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    }
    this.db = new DatabaseSync(dbPath);
    this.migrate();
  }

  private migrate(): void {
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS pvp_players (
        player_id TEXT PRIMARY KEY,
        nickname TEXT NOT NULL,
        elo INTEGER NOT NULL DEFAULT ${INITIAL_ELO},
        wins INTEGER NOT NULL DEFAULT 0,
        losses INTEGER NOT NULL DEFAULT 0,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS pvp_matches (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        room_id TEXT NOT NULL,
        left_player_id TEXT NOT NULL,
        left_nickname TEXT NOT NULL,
        left_race TEXT NOT NULL,
        right_player_id TEXT NOT NULL,
        right_nickname TEXT NOT NULL,
        right_race TEXT NOT NULL,
        winner_side TEXT NOT NULL,
        duration_seconds REAL NOT NULL,
        elo_delta INTEGER NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS endless_scores (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        player_id TEXT NOT NULL,
        nickname TEXT NOT NULL,
        race TEXT NOT NULL,
        waves_cleared INTEGER NOT NULL,
        score INTEGER NOT NULL,
        survival_seconds REAL NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS replays (
        id TEXT PRIMARY KEY,
        room_id TEXT,
        source TEXT NOT NULL,
        mode TEXT NOT NULL,
        seed INTEGER NOT NULL,
        left_name TEXT NOT NULL,
        left_race TEXT NOT NULL,
        right_name TEXT NOT NULL,
        right_race TEXT NOT NULL,
        winner_side TEXT,
        total_ticks INTEGER NOT NULL,
        command_count INTEGER NOT NULL,
        final_checksum INTEGER NOT NULL,
        payload_json TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_pvp_players_elo ON pvp_players (elo DESC, wins DESC);
      CREATE INDEX IF NOT EXISTS idx_endless_scores_rank ON endless_scores (score DESC, waves_cleared DESC);
      CREATE INDEX IF NOT EXISTS idx_replays_created ON replays (created_at DESC);
    `);
  }

  public getOrCreatePlayer(rawPlayerId: string, rawNickname: string): PvpPlayerRow {
    const nickname = sanitizeNickname(rawNickname);
    const playerId = sanitizePlayerId(rawPlayerId, nickname);
    const now = new Date().toISOString();

    const existing = this.db
      .prepare(
        `SELECT player_id, nickname, elo, wins, losses, updated_at
         FROM pvp_players WHERE player_id = ?`
      )
      .get(playerId) as
      | {
          player_id: string;
          nickname: string;
          elo: number;
          wins: number;
          losses: number;
          updated_at: string;
        }
      | undefined;

    if (existing) {
      if (existing.nickname !== nickname) {
        this.db
          .prepare(`UPDATE pvp_players SET nickname = ?, updated_at = ? WHERE player_id = ?`)
          .run(nickname, now, playerId);
      }
      return {
        playerId: existing.player_id,
        nickname,
        elo: existing.elo,
        wins: existing.wins,
        losses: existing.losses,
        updatedAt: now,
      };
    }

    this.db
      .prepare(
        `INSERT INTO pvp_players (player_id, nickname, elo, wins, losses, updated_at)
         VALUES (?, ?, ?, 0, 0, ?)`
      )
      .run(playerId, nickname, INITIAL_ELO, now);

    return {
      playerId,
      nickname,
      elo: INITIAL_ELO,
      wins: 0,
      losses: 0,
      updatedAt: now,
    };
  }

  public recordPvpMatch(input: RecordPvpMatchInput): RecordPvpMatchResult {
    const leftPlayer = this.getOrCreatePlayer(input.left.playerId, input.left.nickname);
    const rightPlayer = this.getOrCreatePlayer(input.right.playerId, input.right.nickname);

    const winner = input.winnerSide === 'left' ? leftPlayer : rightPlayer;
    const loser = input.winnerSide === 'left' ? rightPlayer : leftPlayer;
    const eloUpdate = calculateEloUpdate(winner.elo, loser.elo);
    const now = new Date().toISOString();

    this.db.exec('BEGIN');
    try {
      if (winner.playerId !== loser.playerId) {
        this.db
          .prepare(
            `UPDATE pvp_players
             SET elo = ?, wins = wins + 1, updated_at = ?
             WHERE player_id = ?`
          )
          .run(eloUpdate.winnerNew, now, winner.playerId);

        this.db
          .prepare(
            `UPDATE pvp_players
             SET elo = ?, losses = losses + 1, updated_at = ?
             WHERE player_id = ?`
          )
          .run(eloUpdate.loserNew, now, loser.playerId);
      }

      this.db
        .prepare(
          `INSERT INTO pvp_matches (
            room_id, left_player_id, left_nickname, left_race,
            right_player_id, right_nickname, right_race,
            winner_side, duration_seconds, elo_delta, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          input.roomId,
          leftPlayer.playerId,
          leftPlayer.nickname,
          input.left.race,
          rightPlayer.playerId,
          rightPlayer.nickname,
          input.right.race,
          input.winnerSide,
          Math.max(0, input.durationSeconds),
          eloUpdate.delta,
          now
        );
      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }

    const leftElo = input.winnerSide === 'left' ? eloUpdate.winnerNew : eloUpdate.loserNew;
    const rightElo = input.winnerSide === 'right' ? eloUpdate.winnerNew : eloUpdate.loserNew;

    return {
      leftElo,
      rightElo,
      delta: eloUpdate.delta,
      winnerElo: eloUpdate.winnerNew,
      loserElo: eloUpdate.loserNew,
    };
  }

  public getPvpLeaderboard(limit = 50): PvpPlayerRow[] {
    const safeLimit = Math.max(1, Math.min(100, Math.floor(limit)));
    const rows = this.db
      .prepare(
        `SELECT player_id, nickname, elo, wins, losses, updated_at
         FROM pvp_players
         ORDER BY elo DESC, wins DESC, updated_at ASC
         LIMIT ?`
      )
      .all(safeLimit) as Array<{
      player_id: string;
      nickname: string;
      elo: number;
      wins: number;
      losses: number;
      updated_at: string;
    }>;

    return rows.map((row) => ({
      playerId: row.player_id,
      nickname: row.nickname,
      elo: row.elo,
      wins: row.wins,
      losses: row.losses,
      updatedAt: row.updated_at,
    }));
  }

  public recordEndlessScore(input: RecordEndlessScoreInput): EndlessScoreRow {
    const nickname = sanitizeNickname(input.nickname);
    const playerId = sanitizePlayerId(input.playerId, nickname);
    const wavesCleared = Math.max(0, Math.floor(input.wavesCleared));
    const score = Math.max(0, Math.floor(input.score));
    const survivalSeconds = Math.max(0, Number(input.survivalSeconds) || 0);
    const now = new Date().toISOString();

    const result = this.db
      .prepare(
        `INSERT INTO endless_scores (
          player_id, nickname, race, waves_cleared, score, survival_seconds, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(playerId, nickname, input.race, wavesCleared, score, survivalSeconds, now);

    return {
      id: Number(result.lastInsertRowid),
      playerId,
      nickname,
      race: input.race,
      wavesCleared,
      score,
      survivalSeconds,
      createdAt: now,
    };
  }

  public getEndlessLeaderboard(limit = 50): EndlessScoreRow[] {
    const safeLimit = Math.max(1, Math.min(100, Math.floor(limit)));
    const rows = this.db
      .prepare(
        `SELECT id, player_id, nickname, race, waves_cleared, score, survival_seconds, created_at
         FROM endless_scores
         ORDER BY score DESC, waves_cleared DESC, survival_seconds DESC, id ASC
         LIMIT ?`
      )
      .all(safeLimit) as Array<{
      id: number;
      player_id: string;
      nickname: string;
      race: RaceId;
      waves_cleared: number;
      score: number;
      survival_seconds: number;
      created_at: string;
    }>;

    return rows.map((row) => ({
      id: row.id,
      playerId: row.player_id,
      nickname: row.nickname,
      race: row.race,
      wavesCleared: row.waves_cleared,
      score: row.score,
      survivalSeconds: row.survival_seconds,
      createdAt: row.created_at,
    }));
  }

  public saveReplay(log: ReplayLog, roomId?: string): void {
    this.db
      .prepare(
        `INSERT OR REPLACE INTO replays (
          id, room_id, source, mode, seed,
          left_name, left_race, right_name, right_race,
          winner_side, total_ticks, command_count, final_checksum,
          payload_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        log.id,
        roomId ?? null,
        log.source,
        log.mode,
        log.seed,
        log.leftName,
        log.leftRace,
        log.rightName,
        log.rightRace,
        log.winner,
        log.totalTicks,
        log.commands.length,
        log.finalChecksum,
        JSON.stringify(log),
        log.createdAt
      );
  }

  public listReplays(limit = 30): ReplaySummary[] {
    const safeLimit = Math.max(1, Math.min(100, Math.floor(limit)));
    const rows = this.db
      .prepare(
        `SELECT id, created_at, mode, source, seed,
                left_race, right_race, left_name, right_name,
                winner_side, total_ticks, command_count, final_checksum
         FROM replays
         ORDER BY created_at DESC
         LIMIT ?`
      )
      .all(safeLimit) as Array<{
      id: string;
      created_at: string;
      mode: ReplayLog['mode'];
      source: ReplayLog['source'];
      seed: number;
      left_race: RaceId;
      right_race: RaceId;
      left_name: string;
      right_name: string;
      winner_side: Side | null;
      total_ticks: number;
      command_count: number;
      final_checksum: number;
    }>;

    return rows.map((row) => ({
      id: row.id,
      createdAt: row.created_at,
      mode: row.mode,
      source: row.source,
      seed: row.seed,
      leftRace: row.left_race,
      rightRace: row.right_race,
      leftName: row.left_name,
      rightName: row.right_name,
      winner: row.winner_side,
      totalTicks: row.total_ticks,
      commandCount: row.command_count,
      finalChecksum: row.final_checksum,
    }));
  }

  public getReplayById(id: string): ReplayLog | null {
    const row = this.db
      .prepare(`SELECT payload_json FROM replays WHERE id = ?`)
      .get(id) as { payload_json: string } | undefined;
    if (!row) return null;
    try {
      return parseReplayLog(JSON.parse(row.payload_json));
    } catch {
      return null;
    }
  }

  public close(): void {
    this.db.close();
  }
}
