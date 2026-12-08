import { describe, it, expect } from 'vitest';
import { pipsFromStats, starsForTier, DRIVE_CLASSES } from '../src/utils/carClass.js';
import { CAR_SCHEMES } from '../src/data/vehicles.js';

describe('car classes', () => {
  it('every car has a known driving class', () => {
    for (const s of CAR_SCHEMES) expect(DRIVE_CLASSES[s.driveClass], s.id).toBeTruthy();
  });
  it('pips follow the real stats and stay 1..6', () => {
    const slow = pipsFromStats({ topSpeedMult: 0.85, accelMult: 0.7, steerMult: 0.75, driftChargeMult: 0.75 });
    const fast = pipsFromStats({ topSpeedMult: 1.5, accelMult: 1.7, steerMult: 1.7, driftChargeMult: 1.85 });
    expect(slow).toEqual({ spd: 1, acc: 1, hnd: 1, drf: 1 });
    expect(fast).toEqual({ spd: 6, acc: 6, hnd: 6, drf: 6 });
  });
  it('only the super car is maxed out everywhere', () => {
    const maxed = CAR_SCHEMES.filter((s) => {
      const p = pipsFromStats(s.stats);
      return p.spd === 6 && p.acc === 6 && p.hnd === 6 && p.drf === 6;
    });
    expect(maxed.every((s) => s.tier === 4)).toBe(true);
  });
  it('stars count up with tier', () => {
    expect(starsForTier(0)).toBe(1);
    expect(starsForTier(4)).toBe(5);
  });
});
