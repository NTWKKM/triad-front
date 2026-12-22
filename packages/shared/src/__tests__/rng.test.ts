import { describe, expect, it } from 'vitest';
import { SeededRng } from '../rng.js';

describe('SeededRng', () => {
  it('produces identical sequences for the same seed', () => {
    const a = new SeededRng(424242);
    const b = new SeededRng(424242);

    const seqA = Array.from({ length: 20 }, () => a.nextFloat());
    const seqB = Array.from({ length: 20 }, () => b.nextFloat());
    expect(seqA).toEqual(seqB);
  });

  it('produces different sequences for different seeds', () => {
    const a = new SeededRng(1);
    const b = new SeededRng(2);
    const seqA = Array.from({ length: 10 }, () => a.nextFloat());
    const seqB = Array.from({ length: 10 }, () => b.nextFloat());
    expect(seqA).not.toEqual(seqB);
  });

  it('supports deterministic state save and restore', () => {
    const rng = new SeededRng(999);
    rng.nextFloat();
    rng.nextFloat();
    const saved = rng.getState();
    const expected = [rng.nextFloat(), rng.nextFloat(), rng.nextFloat()];

    const clone = new SeededRng(0);
    clone.setState(saved);
    const actual = [clone.nextFloat(), clone.nextFloat(), clone.nextFloat()];
    expect(actual).toEqual(expected);
  });

  it('stays within bounds for nextRange, nextInt, and chance', () => {
    const rng = new SeededRng(2026);
    for (let i = 0; i < 200; i++) {
      const f = rng.nextRange(0.9, 1.1);
      expect(f).toBeGreaterThanOrEqual(0.9);
      expect(f).toBeLessThan(1.1);

      const n = rng.nextInt(1, 6);
      expect(n).toBeGreaterThanOrEqual(1);
      expect(n).toBeLessThanOrEqual(6);
      expect(Number.isInteger(n)).toBe(true);
    }

    expect(rng.chance(0)).toBe(false);
    expect(rng.chance(1)).toBe(true);
  });
});
