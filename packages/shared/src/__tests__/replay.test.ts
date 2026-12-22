import { describe, expect, it } from 'vitest';
import { BotController } from '../bot.js';
import { DEFAULT_GAME_CONFIG } from '../config.js';
import {
  ReplayPlayer,
  ReplayRecorder,
  computeStateChecksum,
  getCosmeticColors,
  parseCosmeticThemeId,
  parseReplayLog,
  verifyReplayDeterminism,
} from '../replay.js';
import { applyCommand, createGameState, stepSimulation } from '../simulation.js';

describe('Deterministic Replay & Cosmetics', () => {
  it('replays a recorded bot-vs-bot match with bit-identical checksum and state', () => {
    const seed = 777123;
    const state = createGameState({
      mode: 'skirmish',
      seed,
      config: DEFAULT_GAME_CONFIG,
      leftRace: 'human',
      rightRace: 'swarm',
    });

    const recorder = new ReplayRecorder({
      id: 'rep-test-1',
      mode: 'skirmish',
      source: 'skirmish',
      seed,
      leftRace: 'human',
      rightRace: 'swarm',
      leftName: 'Alpha',
      rightName: 'Beta',
      leftCosmetic: 'royal_gold',
      rightCosmetic: 'crimson_iron',
    });

    const leftBot = new BotController({ side: 'left', seed: seed + 1, style: 'balanced' });
    const rightBot = new BotController({ side: 'right', seed: seed + 2, style: 'aggressive' });
    const dt = 1 / DEFAULT_GAME_CONFIG.simulation.tickRate;

    // Run 400 ticks (20 seconds) of active gameplay with commands on both sides
    for (let i = 0; i < 400 && state.winner === null; i += 1) {
      leftBot.step(state, dt, DEFAULT_GAME_CONFIG, (cmd) => {
        recorder.recordCommand(state.tick, cmd);
      });
      rightBot.step(state, dt, DEFAULT_GAME_CONFIG, (cmd) => {
        recorder.recordCommand(state.tick, cmd);
      });
      stepSimulation(state, DEFAULT_GAME_CONFIG);
    }

    const log = recorder.finalize(state);
    expect(log.commands.length).toBeGreaterThan(2);
    expect(log.totalTicks).toBe(state.tick);

    const verification = verifyReplayDeterminism(log, DEFAULT_GAME_CONFIG);
    expect(verification.ok).toBe(true);
    expect(verification.actualChecksum).toBe(log.finalChecksum);
    expect(verification.actualWinner).toBe(state.winner);

    // Also verify seeking backward and forward lands on identical state
    const player = new ReplayPlayer(log, DEFAULT_GAME_CONFIG);
    player.seekToTick(200);
    const midChecksum = player.getCurrentChecksum();
    player.seekToTick(log.totalTicks);
    expect(player.getCurrentChecksum()).toBe(log.finalChecksum);
    expect(player.state.rngState).toBe(state.rngState);
    expect(player.state.players.left.baseHp).toBe(state.players.left.baseHp);
    expect(player.state.players.right.baseHp).toBe(state.players.right.baseHp);
    expect(player.state.units.length).toBe(state.units.length);

    // Rewind to tick 200 and verify checksum matches
    player.seekToTick(200);
    expect(player.getCurrentChecksum()).toBe(midChecksum);
  });

  it('replays endless mode player commands deterministically', () => {
    const seed = 9001;
    const state = createGameState({
      mode: 'endless',
      seed,
      config: DEFAULT_GAME_CONFIG,
      leftRace: 'mech',
      rightRace: 'swarm',
    });

    const recorder = new ReplayRecorder({
      mode: 'endless',
      source: 'endless',
      seed,
      leftRace: 'mech',
      rightRace: 'swarm',
    });

    for (let t = 0; t < 240 && state.winner === null; t += 1) {
      if (t === 0) {
        const cmd = { type: 'build' as const, side: 'left' as const, buildingType: 'melee' as const };
        if (applyCommand(state, cmd, DEFAULT_GAME_CONFIG).ok) {
          recorder.recordCommand(state.tick, cmd);
        }
      }
      if (t === 100) {
        const cmd = { type: 'build' as const, side: 'left' as const, buildingType: 'ranged' as const };
        if (applyCommand(state, cmd, DEFAULT_GAME_CONFIG).ok) {
          recorder.recordCommand(state.tick, cmd);
        }
      }
      stepSimulation(state, DEFAULT_GAME_CONFIG);
    }

    const log = recorder.finalize(state);
    const res = verifyReplayDeterminism(log, DEFAULT_GAME_CONFIG);
    expect(res.ok).toBe(true);
    expect(computeStateChecksum(state)).toBe(log.finalChecksum);
  });

  it('validates replay logs and rejects malformed payloads', () => {
    expect(parseReplayLog(null)).toBeNull();
    expect(parseReplayLog({ version: 2 })).toBeNull();
    expect(
      parseReplayLog({
        version: 1,
        id: 'rep-bad',
        mode: 'skirmish',
        source: 'pvp',
        seed: 123,
        leftRace: 'human',
        rightRace: 'mech',
        totalTicks: 10,
        winner: null,
        finalChecksum: 42,
        commands: [{ tick: 1, command: { type: 'invalid', side: 'left' } }],
      })
    ).toBeNull();

    const parsed = parseReplayLog({
      version: 1,
      id: 'rep-good',
      createdAt: '2026-12-22T00:00:00.000Z',
      mode: 'skirmish',
      source: 'pvp',
      seed: 123,
      leftRace: 'human',
      rightRace: 'mech',
      leftName: 'Alice',
      rightName: 'Bob',
      leftCosmetic: 'emerald_jade',
      rightCosmetic: 'unknown_theme',
      totalTicks: 20,
      winner: 'left',
      finalChecksum: 999,
      commands: [{ tick: 0, command: { type: 'build', side: 'left', buildingType: 'melee' } }],
    });
    expect(parsed).not.toBeNull();
    expect(parsed?.leftCosmetic).toBe('emerald_jade');
    expect(parsed?.rightCosmetic).toBe('classic');
  });

  it('resolves cosmetic themes safely with fallback', () => {
    expect(parseCosmeticThemeId('obsidian_violet')).toBe('obsidian_violet');
    expect(parseCosmeticThemeId('nonexistent')).toBe('classic');
    expect(getCosmeticColors('classic', 'left').bannerHex).toBe(0x2b5cc4);
    expect(getCosmeticColors('classic', 'right').bannerHex).toBe(0xa82834);
    expect(getCosmeticColors('royal_gold', 'right').bannerHex).toBe(0xc9962c);
  });
});
