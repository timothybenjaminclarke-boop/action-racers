import { describe, it, expect } from 'vitest';
import { COURSES } from '../src/data/courses.js';
import { jumpHeight, jumpSlope, FREE_JUMP, freeJumpTime, launchUpSpeed, minClearSpeed, flightHeight, crossesLip } from '../src/utils/foundryMath.js';
import { inTetheredFlight } from '../src/utils/physicsMath.js';

describe('Jump flight is a real gravity arc', () => {
  const j = { takeoffU: 0.2, landU: 0.24, height: 6, gapStart: 0.21, gapEnd: 0.23 };

  it('falls with constant acceleration (a parabola, not a hover)', () => {
    // equal steps in progress = equal steps in time, because speed is held in the air
    const h = Array.from({ length: 21 }, (_, k) => jumpHeight(j, k / 20));
    const d2 = [];
    for (let k = 1; k < 20; k++) d2.push(h[k + 1] - 2 * h[k] + h[k - 1]);
    for (const v of d2) expect(v).toBeCloseTo(d2[0], 9);
    expect(d2[0]).toBeLessThan(0);
    expect(jumpHeight(j, 0.5)).toBeCloseTo(6);
  });

  it('slope matches the arc', () => {
    const span = 80;
    for (const p of [0.1, 0.3, 0.5, 0.8]) {
      const e = 1e-5;
      const num = (jumpHeight(j, p + e) - jumpHeight(j, p - e)) / (2 * e * span);
      expect(jumpSlope(j, p, span)).toBeCloseTo(num, 6);
    }
  });

  it('cars on a jump or an updraft are flying (throttle and brake are ignored)', () => {
    expect(inTetheredFlight({ foundryJumpIdx: 0 })).toBe(true);
    expect(inTetheredFlight({ foundryJumpIdx: -1 })).toBe(false);
    expect(inTetheredFlight({ thermalIdx: 2, airLift: 4 })).toBe(true);
    expect(inTetheredFlight({ thermalIdx: 2, airLift: 0.1 })).toBe(false); // just caught the vent
    expect(inTetheredFlight({})).toBe(false);
  });
});

describe('Free-flight jumps (real gravity)', () => {
  const g = 35;

  it('a design-speed car lands just past the gap at the road height there', () => {
    const gap = 50;
    const T = freeJumpTime(gap);
    for (const dh of [-12, 0, 12]) {
      const vUp = launchUpSpeed(dh, T, g);
      expect(flightHeight(vUp, g, T)).toBeCloseTo(dh, 9);
      expect(vUp).toBeGreaterThan(0); // always leaves the lip upward
    }
    expect(FREE_JUMP.designSpeed * T).toBeCloseTo(gap + FREE_JUMP.landPastGapM, 9);
  });

  it('time in the air does not depend on speed: slow cars fall short, fast cars fly further', () => {
    const gap = 40;
    const T = freeJumpTime(gap);
    const vMin = minClearSpeed(gap);
    expect(vMin * T).toBeCloseTo(gap, 9);
    expect((vMin - 8) * T).toBeLessThan(gap); // into the gap
    expect(80 * T).toBeGreaterThan(gap + FREE_JUMP.landPastGapM);
    // a racing car (~55 m/s) clears comfortably; a crawling one (<30) can't
    expect(vMin).toBeLessThan(45);
    expect(vMin).toBeGreaterThan(30);
  });

  it('launches at the lip (start of the gap), forward only', () => {
    const j = { takeoffU: 0.2, landU: 0.24, height: 6, gapStart: 0.21, gapEnd: 0.23 };
    expect(crossesLip(j, 0.2095, 0.2105)).toBe(true);
    expect(crossesLip(j, 0.2105, 0.2095)).toBe(false);
    expect(crossesLip(j, 0.205, 0.2099)).toBe(false);
  });
});

describe('Wormhole fork corkscrews', () => {
  const c = COURSES.find((x) => x.id === 'wormhole');

  it('every fork does a full roll while its two decks are apart', () => {
    for (const sp of c.splits) {
      const span = sp.end - sp.start;
      const roll = c.corkscrewTwistZones.find((tw) => tw.start >= sp.start && tw.end <= sp.end);
      expect(roll).toBeDefined();
      expect(Math.abs(roll.turns)).toBe(1);
      // inside the fully separated middle of the split (decks ramp apart over the first/last 22%)
      expect(roll.start).toBeGreaterThanOrEqual(sp.start + span * 0.22 - 1e-4);
      expect(roll.end).toBeLessThanOrEqual(sp.end - span * 0.22 + 1e-4);
    }
  });

  it('twist zones never overlap', () => {
    const z = [...c.corkscrewTwistZones].sort((a, b) => a.start - b.start);
    for (let k = 1; k < z.length; k++) expect(z[k].start).toBeGreaterThan(z[k - 1].end);
  });
});
