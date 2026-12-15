import { describe, it, expect } from 'vitest';
import { weatherForLap, onPuddle, puddleGrip, puddleBoostSec } from '../src/utils/stormMath.js';

// Storm Coast is archived (Galactic Warpway took its slot back); its weather and puddle code is
// still in src/, so keep checking the maths with a sample puddle.
const storm = { width: 28, puddles: [{ u: 0.054, lat: -4, halfLen: 9, halfW: 4 }] };
const L = 2706;

describe('Storm Coast weather', () => {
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
});

describe('Galactic Warpway is back', () => {
  it("takes Storm Coast's Cosmic Cup slot", async () => {
    const { COURSES, GRAND_PRIXS } = await import('../src/data/courses.js');
    const w = COURSES.find((c) => c.id === 'space');
    expect(COURSES.find((c) => c.id === 'storm')).toBeUndefined();
    expect(COURSES.indexOf(w)).toBe(10);
    expect(w.issueNum).toBe(11);
    expect(GRAND_PRIXS.find((g) => g.id === 'cosmic').courseIndices).toContain(10);
    // four floating streets joined by portals; street 2 is upside down
    expect(w.segments).toHaveLength(4);
    expect(w.invertedSegments).toEqual([1]);
  });
});
