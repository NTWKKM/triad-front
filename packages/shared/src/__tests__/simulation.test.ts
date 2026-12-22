import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG } from '../config.js';
import { applyCommand, createGameState, stepSimulation } from '../simulation.js';

describe('simulation engine (Phase 1)', () => {
  it('runs deterministically for the same seed and commands', () => {
    const a = createGameState({ seed: 12345 });
    const b = createGameState({ seed: 12345 });

    applyCommand(a, { type: 'build', side: 'left', buildingType: 'melee' });
    applyCommand(a, { type: 'build', side: 'right', buildingType: 'ranged' });

    applyCommand(b, { type: 'build', side: 'left', buildingType: 'melee' });
    applyCommand(b, { type: 'build', side: 'right', buildingType: 'ranged' });

    for (let t = 0; t < 400; t++) {
      stepSimulation(a, DEFAULT_GAME_CONFIG);
      stepSimulation(b, DEFAULT_GAME_CONFIG);
    }

    expect(a).toEqual(b);
  });

  it('validates gold, slots, and refunds 60% on building sell', () => {
    const state = createGameState({ seed: 10 });
    expect(state.players.left.gold).toBe(300);

    const buildRes = applyCommand(state, { type: 'build', side: 'left', buildingType: 'melee' });
    expect(buildRes.ok).toBe(true);
    expect(state.players.left.gold).toBe(200);
    expect(state.players.left.buildings).toHaveLength(1);

    const sellRes = applyCommand(state, {
      type: 'sell',
      side: 'left',
      buildingId: buildRes.buildingId!,
    });
    expect(sellRes.ok).toBe(true);
    expect(sellRes.refund).toBe(60);
    expect(state.players.left.gold).toBe(260);
    expect(state.players.left.buildings).toHaveLength(0);
  });

  it('separates overlapping units in 2D (body-blocking)', () => {
    const state = createGameState({ seed: 55 });
    // Build two melee barracks on left so two units spawn at the same tick
    applyCommand(state, { type: 'build', side: 'left', buildingType: 'melee' });
    applyCommand(state, { type: 'build', side: 'left', buildingType: 'melee' });

    // Step 2 seconds (40 ticks) so both spawn at 1.5s and separate over 0.5s
    for (let t = 0; t < 40; t++) {
      stepSimulation(state, DEFAULT_GAME_CONFIG);
    }

    expect(state.units).toHaveLength(2);
    const [u1, u2] = state.units;
    // Place them directly on top of each other to verify separation pushes them apart
    u1!.x = 15;
    u1!.y = 0;
    u2!.x = 15;
    u2!.y = 0;

    for (let t = 0; t < 15; t++) {
      stepSimulation(state, DEFAULT_GAME_CONFIG);
    }

    const dist = Math.hypot(u2!.x - u1!.x, u2!.y - u1!.y);
    expect(dist).toBeGreaterThan(0.5);
  });

  it('captures center point after 5 seconds uncontested and awards income every 5s', () => {
    const state = createGameState({ seed: 77 });
    applyCommand(state, { type: 'build', side: 'left', buildingType: 'melee' });

    let captured = false;
    let incomeEvents = 0;

    // Run up to 30 seconds (600 ticks)
    for (let t = 0; t < 600; t++) {
      const evs = stepSimulation(state, DEFAULT_GAME_CONFIG);
      for (const e of evs) {
        if (e.type === 'center_captured' && e.side === 'left') captured = true;
        if (e.type === 'income' && e.side === 'left') incomeEvents++;
      }
    }

    expect(captured).toBe(true);
    expect(state.centerPoint.controlledBy).toBe('left');
    expect(incomeEvents).toBe(6); // 30s / 5s = 6 income ticks
  });

  it('declares victory when an unopposed army destroys the enemy base', () => {
    const state = createGameState({ seed: 99 });
    // Build 3 melee barracks on left (cost 300)
    applyCommand(state, { type: 'build', side: 'left', buildingType: 'melee' });
    applyCommand(state, { type: 'build', side: 'left', buildingType: 'melee' });
    applyCommand(state, { type: 'build', side: 'left', buildingType: 'melee' });

    for (let t = 0; t < 2400 && state.winner === null; t++) {
      stepSimulation(state, DEFAULT_GAME_CONFIG);
    }

    expect(state.winner).toBe('left');
    expect(state.players.right.baseHp).toBe(0);
  });
});
