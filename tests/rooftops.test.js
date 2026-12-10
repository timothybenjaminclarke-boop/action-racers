import { describe, it, expect } from 'vitest';
import { COURSES, GRAND_PRIXS } from '../src/data/courses.js';
import { inZone, cableGust, stepLean, balancingSteer, fallsOff, CABLE } from '../src/utils/rooftopsMath.js';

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
    const us = [R.cable.start, R.cable.end, ...R.billboards];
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

  it('keeps the hops, cable and billboards from overlapping each other', () => {
    const spans = [
      ...course.crossoverJumps.map((j) => ({ start: j.takeoffU, end: j.landU })),
      { start: R.cable.start, end: R.cable.end },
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

describe('Grind cable balance', () => {
  it('a hands-off car falls within a few seconds', () => {
    let lean = 0;
    let t = 0;
    while (!fallsOff(lean) && t < 10) {
      lean = stepLean(lean, 0, cableGust(t, 0.67), 1 / 60);
      t += 1 / 60;
    }
    expect(t).toBeLessThan(1.6);
  });

  it('the cable takes longer to cross at grind speed than a hands-off car can stay on', () => {
    let lean = 0;
    let t = 0;
    while (!fallsOff(lean) && t < 10) {
      lean = stepLean(lean, 0, cableGust(t, 0.67), 1 / 60);
      t += 1 / 60;
    }
    const lapMetres = 1642; // Metropolis lap length (m)
    const crossSecs = ((R.cable.end - R.cable.start) * lapMetres) / CABLE.grindSpeed;
    expect(crossSecs).toBeGreaterThan(t);
  });

  it('steering against the lean keeps you on for the whole cable', () => {
    let lean = 0;
    for (let t = 0; t < 6; t += 1 / 60) {
      const g = cableGust(t, 0.67);
      lean = stepLean(lean, balancingSteer(lean, g), g, 1 / 60);
      expect(fallsOff(lean)).toBe(false);
    }
  });

  it('steering away from the lean (what the HUD says) recovers it', () => {
    let lean = 0.6;
    for (let k = 0; k < 30; k++) lean = stepLean(lean, -1, 0, 1 / 60); // positive lean, steer LEFT
    expect(lean).toBeLessThan(0.6);
  });

  it('steering the wrong way throws you off fast', () => {
    let lean = 0.1;
    let t = 0;
    while (!fallsOff(lean) && t < 10) {
      lean = stepLean(lean, Math.sign(lean), 0, 1 / 60); // steering INTO the lean
      t += 1 / 60;
    }
    expect(t).toBeLessThan(1.5);
  });
});
