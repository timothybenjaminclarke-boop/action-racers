import { describe, it, expect } from 'vitest';
import { COURSES, GRAND_PRIXS } from '../src/data/courses.js';
import { inZone } from '../src/utils/rooftopsMath.js';
import { minClearSpeed } from '../src/utils/foundryMath.js';

const course = COURSES.find((c) => c.id === 'metropolis');
const R = course.rooftops;
const sp = course.splits[R.splitIdx];
// The rooftop lane is fully up between 22% and 78% of the fork (the rest is the ramp / drop)
const flat = { start: sp.start + (sp.end - sp.start) * 0.22, end: sp.start + (sp.end - sp.start) * 0.78 };
const deckCentre = -(course.width / 2 + sp.extraOut + sp.maxGap) / 2;

describe('Metropolis Rooftops layout', () => {
  it('is still race 1 of the Justice Cup with the same id (saved progress keeps working)', () => {
    expect(COURSES.indexOf(course)).toBe(0);
    expect(GRAND_PRIXS[0].courseIndices[0]).toBe(0);
  });

  it('climbs the rooftop lane, keeps the street lane at street level', () => {
    expect(sp.leftElev).toBe(R.elev);
    expect(sp.rightElev).toBe(0);
    expect(R.side).toBe(-1);
  });

  it('puts every rooftop feature on the flat roof part of the left lane', () => {
    const us = [...R.billboards];
    for (const j of course.crossoverJumps) {
      expect(j.side).toBe(R.side);
      us.push(j.takeoffU, j.landU);
    }
    for (const u of us) expect(inZone(flat, u)).toBeGreaterThanOrEqual(0);
    for (const b of course.solarBeams) {
      expect(inZone(flat, b.u)).toBeGreaterThanOrEqual(0);
      expect(b.center).toBeCloseTo(deckCentre, 1);
      expect(Math.abs(b.center) - b.amp).toBeGreaterThan(sp.maxGap); // never sweeps into the street
      expect(b.elev).toBe(R.elev);
    }
  });

  it('keeps the jumps and billboards from overlapping each other', () => {
    const spans = [
      ...course.crossoverJumps.map((j) => ({ start: j.takeoffU, end: j.landU })),
      ...R.billboards.map((u) => ({ start: u - 0.002, end: u + 0.002 })),
    ].sort((a, b) => a.start - b.start);
    for (let k = 1; k < spans.length; k++) expect(spans[k].start).toBeGreaterThan(spans[k - 1].end);
  });

  it('street lane keeps a pad; nothing sits in the gap between the lanes', () => {
    const inFork = course.boostPads.filter((p) => inZone(sp, p.u) >= 0);
    expect(inFork.some((p) => p.lat > sp.maxGap)).toBe(true);
    for (const p of inFork) expect(Math.abs(p.lat)).toBeGreaterThan(sp.maxGap + 2);
  });
});

describe('Rooftop ring jump (replaces the grind cable)', () => {
  const ring = course.crossoverJumps.filter((j) => j.ring);
  const lapMetres = 1642; // Metropolis lap length (m)

  it('has one big tower-to-tower jump with a Nitro ring, on the rooftop lane', () => {
    expect(R.cable).toBeUndefined();
    expect(ring).toHaveLength(1);
    expect(ring[0].side).toBe(R.side);
  });

  it('is a real gap that a car at full speed clears and a slow one drops into', () => {
    const gapM = (ring[0].gapEnd - ring[0].gapStart) * lapMetres;
    expect(gapM).toBeGreaterThan(35);
    expect(minClearSpeed(gapM)).toBeLessThan(50); // top speed without boost is ~56
    expect(minClearSpeed(gapM)).toBeGreaterThan(30);
    // the alley hops are short: anyone moving clears them
    for (const j of course.crossoverJumps.filter((x) => !x.ring)) {
      expect(minClearSpeed((j.gapEnd - j.gapStart) * lapMetres)).toBeLessThan(30);
    }
  });

  it('has a boost pad on the rooftop lane before the jumps', () => {
    const firstLip = Math.min(...course.crossoverJumps.map((j) => j.gapStart));
    expect(course.boostPads.some((p) => p.lat * R.side > 0 && p.u > sp.start && p.u < firstLip)).toBe(true);
  });
});
