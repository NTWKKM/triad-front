import { describe, expect, it } from 'vitest';
import {
  aggregateBalanceReport,
  buildMatchSchedule,
  runHeadlessMatch,
} from '../balance.js';

describe('Phase 6 — Headless Balance Simulator', () => {
  it('runs deterministic headless matches for identical seeds', () => {
    const a = runHeadlessMatch({
      leftRace: 'human',
      rightRace: 'swarm',
      seed: 424242,
      maxSeconds: 60,
    });
    const b = runHeadlessMatch({
      leftRace: 'human',
      rightRace: 'swarm',
      seed: 424242,
      maxSeconds: 60,
    });

    expect(a).toEqual(b);
    expect(a.durationSeconds).toBeGreaterThan(0);
  });

  it('builds balanced symmetric schedules and aggregates metrics cleanly', () => {
    const schedule = buildMatchSchedule({
      crossGamesPerOrderedPair: 1,
      mirrorGamesPerRace: 1,
      baseSeed: 7000,
      maxSeconds: 45,
    });
    expect(schedule).toHaveLength(9);

    const results = schedule.map((spec) => runHeadlessMatch(spec));
    const report = aggregateBalanceReport(results);

    expect(report.totalGames).toBe(9);
    expect(report.crossGames).toBe(6);
    expect(report.mirrorGames).toBe(3);
    expect(report.matchups).toHaveLength(3);
    expect(report.mirrors).toHaveLength(3);
  });
});
