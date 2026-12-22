import { describe, expect, it } from 'vitest';
import {
  BotController,
  DEFAULT_GAME_CONFIG,
  applyCommand,
  computeWaveMultipliers,
  createGameState,
  getWaveRoleWeights,
  stepSimulation,
  type SimEvent,
} from '../index.js';

function advanceSeconds(state: ReturnType<typeof createGameState>, seconds: number): SimEvent[] {
  const ticks = Math.round(seconds * DEFAULT_GAME_CONFIG.simulation.tickRate);
  const allEvents: SimEvent[] = [];
  for (let i = 0; i < ticks; i++) {
    allEvents.push(...stepSimulation(state, DEFAULT_GAME_CONFIG));
  }
  return allEvents;
}

describe('Phase 3: Endless Wave Director & Practice Bot', () => {
  it('spawns Wave 1 after firstWaveDelaySeconds and emits wave_started', () => {
    const state = createGameState({
      mode: 'endless',
      seed: 101,
      leftRace: 'human',
      rightRace: 'swarm',
      endlessPersonality: 'balanced',
    });

    expect(state.mode).toBe('endless');
    expect(state.endless).not.toBeNull();
    expect(state.endless!.waveNumber).toBe(0);

    const events = advanceSeconds(state, DEFAULT_GAME_CONFIG.endless.firstWaveDelaySeconds + 0.1);
    const waveStarted = events.find((e) => e.type === 'wave_started');
    expect(waveStarted).toBeDefined();
    expect(state.endless!.waveNumber).toBe(1);
    expect(state.units.filter((u) => u.side === 'right').length).toBeGreaterThan(0);
  });

  it('scales wave HP and ATK strictly upward across waves and reflects personality modifiers', () => {
    const w1Bal = computeWaveMultipliers(1, 'balanced', DEFAULT_GAME_CONFIG);
    const w5Bal = computeWaveMultipliers(5, 'balanced', DEFAULT_GAME_CONFIG);
    const w10Bal = computeWaveMultipliers(10, 'balanced', DEFAULT_GAME_CONFIG);

    expect(w5Bal.hpMultiplier).toBeGreaterThan(w1Bal.hpMultiplier);
    expect(w10Bal.hpMultiplier).toBeGreaterThan(w5Bal.hpMultiplier);
    expect(w5Bal.atkMultiplier).toBeGreaterThan(w1Bal.atkMultiplier);
    expect(w10Bal.atkMultiplier).toBeGreaterThan(w5Bal.atkMultiplier);

    const w5Rush = computeWaveMultipliers(5, 'rush', DEFAULT_GAME_CONFIG);
    const w5Turtle = computeWaveMultipliers(5, 'turtle', DEFAULT_GAME_CONFIG);
    expect(w5Rush.waveInterval).toBeLessThan(w5Turtle.waveInterval);
    expect(w5Turtle.hpMultiplier).toBeGreaterThan(w5Rush.hpMultiplier);
  });

  it('detects wave clear, awards bonus gold, emits wave_cleared, and trims timer', () => {
    const state = createGameState({
      mode: 'endless',
      seed: 202,
      leftRace: 'human',
      rightRace: 'human',
      endlessPersonality: 'balanced',
    });

    advanceSeconds(state, DEFAULT_GAME_CONFIG.endless.firstWaveDelaySeconds + 0.1);
    expect(state.endless!.waveNumber).toBe(1);
    expect(state.endless!.wavesCleared).toBe(0);

    // Simulate player clearing all wave 1 enemies
    const goldBefore = state.players.left.gold;
    state.units = state.units.filter((u) => u.side !== 'right');

    const events = stepSimulation(state, DEFAULT_GAME_CONFIG);
    const cleared = events.find((e) => e.type === 'wave_cleared');
    expect(cleared).toBeDefined();
    if (cleared && cleared.type === 'wave_cleared') {
      expect(cleared.waveNumber).toBe(1);
      expect(cleared.bonusGold).toBe(
        DEFAULT_GAME_CONFIG.endless.clearBonusGoldBase +
          1 * DEFAULT_GAME_CONFIG.endless.clearBonusGoldPerWave
      );
      expect(state.players.left.gold).toBe(goldBefore + cleared.bonusGold);
    }
    expect(state.endless!.wavesCleared).toBe(1);
    expect(state.endless!.waveTimer).toBeLessThanOrEqual(
      DEFAULT_GAME_CONFIG.endless.clearFastForwardSeconds
    );
    expect(state.endless!.score).toBeGreaterThanOrEqual(100);
  });

  it('keeps the right Endless Wave Portal invulnerable while allowing left base Defeat', () => {
    const state = createGameState({
      mode: 'endless',
      seed: 303,
      leftRace: 'mech',
      rightRace: 'swarm',
      endlessPersonality: 'rush',
    });

    // Give left a strong army right next to the right portal
    state.players.left.gold = 2000;
    applyCommand(state, { type: 'build', side: 'left', buildingType: 'melee' }, DEFAULT_GAME_CONFIG);
    applyCommand(state, { type: 'build', side: 'left', buildingType: 'melee' }, DEFAULT_GAME_CONFIG);
    applyCommand(state, { type: 'build', side: 'left', buildingType: 'ranged' }, DEFAULT_GAME_CONFIG);

    const initialRightHp = state.players.right.baseHp;
    // Advance long enough for left units to march across the lane if unopposed
    state.endless!.waveTimer = 999; // pause waves temporarily
    advanceSeconds(state, 25);

    expect(state.players.right.baseHp).toBe(initialRightHp);
    expect(state.winner).toBeNull();

    // Now test Defeat when left base falls
    state.players.left.baseHp = 1;
    state.units = [];
    state.endless!.waveTimer = 0.05;
    advanceSeconds(state, 25);
    expect(state.winner).toBe('right');
  });

  it('counter-picks Light-heavy player armies with Ranged and player Towers with Siege', () => {
    const baseState = createGameState({
      mode: 'endless',
      seed: 404,
      leftRace: 'human',
      rightRace: 'human',
      endlessPersonality: 'balanced',
    });
    const baseline = getWaveRoleWeights(4, 'balanced', baseState, DEFAULT_GAME_CONFIG);

    // Light-heavy player army
    const lightState = createGameState({
      mode: 'endless',
      seed: 404,
      leftRace: 'human',
      rightRace: 'human',
      endlessPersonality: 'balanced',
    });
    lightState.players.left.gold = 1000;
    applyCommand(lightState, { type: 'build', side: 'left', buildingType: 'melee' }, DEFAULT_GAME_CONFIG);
    applyCommand(lightState, { type: 'build', side: 'left', buildingType: 'melee' }, DEFAULT_GAME_CONFIG);
    applyCommand(lightState, { type: 'build', side: 'left', buildingType: 'melee' }, DEFAULT_GAME_CONFIG);
    const vsLight = getWaveRoleWeights(4, 'balanced', lightState, DEFAULT_GAME_CONFIG);
    expect(vsLight.ranged).toBeGreaterThan(baseline.ranged);

    // Player with Defense Towers
    const towerState = createGameState({
      mode: 'endless',
      seed: 404,
      leftRace: 'human',
      rightRace: 'human',
      endlessPersonality: 'balanced',
    });
    towerState.players.left.techLevel = 2;
    towerState.players.left.maxSlots = 10;
    towerState.players.left.gold = 1000;
    applyCommand(towerState, { type: 'build', side: 'left', buildingType: 'tower' }, DEFAULT_GAME_CONFIG);
    applyCommand(towerState, { type: 'build', side: 'left', buildingType: 'tower' }, DEFAULT_GAME_CONFIG);
    const vsTowers = getWaveRoleWeights(4, 'balanced', towerState, DEFAULT_GAME_CONFIG);
    expect(vsTowers.siege).toBeGreaterThan(baseline.siege);
  });

  it('rotates Wave Director personality every personalitySwitchEveryWaves waves', () => {
    const state = createGameState({
      mode: 'endless',
      seed: 505,
      leftRace: 'human',
      rightRace: 'human',
      endlessPersonality: 'balanced',
    });

    const seenPersonalities = new Set<string>();
    for (let i = 0; i < 6; i++) {
      state.endless!.waveTimer = 0.05;
      stepSimulation(state, DEFAULT_GAME_CONFIG);
      seenPersonalities.add(state.endless!.personality);
    }
    expect(state.endless!.waveNumber).toBe(6);
    expect(seenPersonalities.size).toBeGreaterThanOrEqual(2);
  });

  it('BotController is deterministic and strictly obeys player gold, slot, and tech rules', () => {
    const runMatch = (seed: number) => {
      const state = createGameState({
        mode: 'skirmish',
        seed,
        leftRace: 'human',
        rightRace: 'mech',
      });
      const leftBot = new BotController({ side: 'left', seed, style: 'balanced' });
      const rightBot = new BotController({ side: 'right', seed, style: 'aggressive' });
      const dt = 1 / DEFAULT_GAME_CONFIG.simulation.tickRate;

      for (let t = 0; t < 20 * 120; t++) {
        if (state.winner !== null) break;
        leftBot.step(state, dt, DEFAULT_GAME_CONFIG);
        rightBot.step(state, dt, DEFAULT_GAME_CONFIG);
        stepSimulation(state, DEFAULT_GAME_CONFIG);

        // Verify rule invariants every tick
        for (const side of ['left', 'right'] as const) {
          const p = state.players[side];
          expect(p.gold).toBeGreaterThanOrEqual(0);
          expect(p.buildings.length).toBeLessThanOrEqual(p.maxSlots);
          for (const b of p.buildings) {
            expect(p.techLevel).toBeGreaterThanOrEqual(DEFAULT_GAME_CONFIG.buildings[b.type].techRequired);
          }
        }
      }
      return state;
    };

    const runA = runMatch(777);
    const runB = runMatch(777);

    // Deterministic parity
    expect(runA.tick).toBe(runB.tick);
    expect(runA.rngState).toBe(runB.rngState);
    expect(runA.players.left.gold).toBe(runB.players.left.gold);
    expect(runA.players.right.gold).toBe(runB.players.right.gold);
    expect(runA.players.left.buildings.length).toBe(runB.players.left.buildings.length);
    expect(runA.players.right.buildings.length).toBe(runB.players.right.buildings.length);

    // Both bots actively played (built buildings and progressed)
    expect(runA.players.left.buildings.length).toBeGreaterThanOrEqual(3);
    expect(runA.players.right.buildings.length).toBeGreaterThanOrEqual(3);
  }, 15000);
});
