import { describe, it, expect } from 'vitest';
import {
  thermalProgress,
  thermalHeight,
  thermalRings,
  entersThermal,
  passesRing,
} from '../src/utils/thermalMath.js';
import { COURSES, GRAND_PRIXS } from '../src/data/courses.js';

const canyon = COURSES.find((c) => c.id === 'canyon');

describe('Updraft Canyon thermals', () => {
  it('replaces Themyscira in the same slot and cup', () => {
    expect(COURSES.find((c) => c.id === 'themyscira')).toBeUndefined();
    expect(COURSES.indexOf(canyon)).toBe(7);
    expect(GRAND_PRIXS[1].courseIndices).toContain(7);
  });

  it('keeps boost pads and item rows out of every flight arc (they are skipped while airborne)', () => {
    for (const th of canyon.thermals) {
      for (const pad of canyon.boostPads) expect(thermalProgress(th, pad.u)).toBe(-1);
      for (const row of canyon.itemRows) expect(thermalProgress(th, row)).toBe(-1);
    }
  });

  it('flies a smooth arc that starts and ends on the road', () => {
    const th = canyon.thermals[0];
    expect(thermalHeight(th, 0)).toBe(0);
    expect(thermalHeight(th, 1)).toBe(0);
    expect(thermalHeight(th, 0.5)).toBeCloseTo(th.height);
    expect(thermalProgress(th, th.u + th.spanU * 0.25)).toBeCloseTo(0.25);
    expect(thermalProgress(th, th.u - 0.01)).toBe(-1);
    expect(thermalProgress(th, th.u + th.spanU + 0.001)).toBe(-1);
  });

  it('handles a thermal that wraps past the finish line', () => {
    const th = { u: 0.98, lat: 0, halfW: 6, spanU: 0.05, height: 10, rings: [[0.5, 0]] };
    expect(thermalProgress(th, 0.005)).toBeCloseTo(0.5);
    expect(thermalRings(th)[0].u).toBeCloseTo(0.005);
    expect(entersThermal(th, 0.979, 0.981, 0)).toBe(true);
  });

  it('places rings on the arc, at the same height a car will be at that point', () => {
    for (const th of canyon.thermals) {
      for (const ring of thermalRings(th)) {
        const frac = thermalProgress(th, ring.u);
        expect(thermalHeight(th, frac)).toBeCloseTo(ring.h, 3);
        expect(Math.abs(ring.lat)).toBeLessThan(canyon.width / 2 - 3);
      }
    }
  });

  it('only triggers on entry inside the catch width, and counts rings you fly through', () => {
    const th = canyon.thermals[0];
    expect(entersThermal(th, th.u - 0.001, th.u + 0.001, th.lat + 2)).toBe(true);
    expect(entersThermal(th, th.u - 0.001, th.u + 0.001, th.lat + th.halfW + 1)).toBe(false);
    expect(entersThermal(th, th.u + 0.001, th.u + 0.002, th.lat)).toBe(false);
    const ring = thermalRings(th)[1];
    expect(passesRing(ring, ring.u - 0.0005, ring.u + 0.0005, ring.lat + 1, ring.h)).toBe(true);
    expect(passesRing(ring, ring.u - 0.0005, ring.u + 0.0005, ring.lat + 5, ring.h)).toBe(false);
    expect(passesRing(ring, ring.u - 0.0005, ring.u + 0.0005, ring.lat, 0)).toBe(false);
  });
});
