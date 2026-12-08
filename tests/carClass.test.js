import { describe, it, expect } from 'vitest';
import { pipsFromStats, starsForTier, DRIVE_CLASSES, LEAGUE_SLOTS } from '../src/utils/carClass.js';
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
  it('every league has exactly one car of each type, and power climbs league by league', () => {
    for (let t = 0; t < 4; t++) {
      const types = CAR_SCHEMES.filter((c) => c.tier === t).map((c) => c.driveClass).sort();
      expect(types, `league ${t + 1}`).toEqual([...LEAGUE_SLOTS].sort());
      for (const cls of LEAGUE_SLOTS) {
        if (t === 0) continue;
        const now = CAR_SCHEMES.find((c) => c.tier === t && c.driveClass === cls).stats.topSpeedMult;
        const before = CAR_SCHEMES.find((c) => c.tier === t - 1 && c.driveClass === cls).stats.topSpeedMult;
        expect(now, `${cls} L${t + 1}`).toBeGreaterThan(before);
      }
    }
  });
  it('super-powered cars have a Q special and unlock with their own cup', () => {
    for (const c of CAR_SCHEMES.filter((x) => x.driveClass === 'super' && x.tier < 4)) {
      expect(c.abilityType, c.id).toBeTruthy();
      expect(c.unlockGpId, c.id).toBeTruthy();
    }
  });
  it('stars count up with tier', () => {
    expect(starsForTier(0)).toBe(1);
    expect(starsForTier(4)).toBe(5);
  });
});
