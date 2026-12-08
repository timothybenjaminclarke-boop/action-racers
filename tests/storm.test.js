import { describe, it, expect } from 'vitest';
import { weatherForLap, onPuddle, puddleGrip, puddleBoostSec } from '../src/utils/stormMath.js';
import { COURSES, GRAND_PRIXS } from '../src/data/courses.js';

const storm = COURSES.find((c) => c.id === 'storm');
const L = 2706;

describe('Storm Coast weather', () => {
  it('replaces Lantern Citadel in the same slot and cup', () => {
    expect(COURSES.find((c) => c.id === 'oa')).toBeUndefined();
    expect(COURSES.indexOf(storm)).toBe(10);
    expect(GRAND_PRIXS[2].courseIndices).toContain(10);
  });

  it('changes weather each lap: clear, storm, dawn', () => {
    expect(weatherForLap(1)).toBe('clear');
    expect(weatherForLap(2)).toBe('storm');
    expect(weatherForLap(3)).toBe('dawn');
    expect(weatherForLap(4)).toBe('dawn');
  });

  it('only storm puddles change grip, and only dawn puddles boost', () => {
    expect(puddleGrip('clear')).toBeNull();
    expect(puddleGrip('dawn')).toBeNull();
    const g = puddleGrip('storm');
    expect(g.driftChargeMult).toBeGreaterThan(1);
    expect(g.steerMult).toBeLessThan(1);
    expect(puddleBoostSec('storm')).toBe(0);
    expect(puddleBoostSec('dawn')).toBeGreaterThan(0);
  });

  it('uses the elliptical outline drawn on the road', () => {
    const p = storm.puddles[0];
    expect(onPuddle(p, p.u, p.lat, L)).toBe(true);
    expect(onPuddle(p, p.u, p.lat + p.halfW * 0.9, L)).toBe(true);
    expect(onPuddle(p, p.u, p.lat + p.halfW * 1.1, L)).toBe(false);
    expect(onPuddle(p, p.u + (p.halfLen * 0.9) / L, p.lat, L)).toBe(true);
    expect(onPuddle(p, p.u + (p.halfLen * 1.1) / L, p.lat, L)).toBe(false);
    // Corner of the bounding box is outside the ellipse
    expect(onPuddle(p, p.u + (p.halfLen * 0.8) / L, p.lat + p.halfW * 0.8, L)).toBe(false);
  });

  it('keeps puddles on the road and clear of boost pads and item rows', () => {
    for (const p of storm.puddles) {
      expect(Math.abs(p.lat) + p.halfW).toBeLessThanOrEqual(storm.width / 2);
      const halfU = p.halfLen / L;
      for (const pad of storm.boostPads) expect(Math.abs(pad.u - p.u)).toBeGreaterThan(halfU + 0.004);
      for (const row of storm.itemRows) expect(Math.abs(row - p.u)).toBeGreaterThan(halfU + 0.004);
    }
  });
});
