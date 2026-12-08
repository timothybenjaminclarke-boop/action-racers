import { describe, it, expect } from 'vitest';
import { flyoverShotPlan, signatureShots, easeInOut } from '../src/utils/flyoverMath.js';
import { COURSES } from '../src/data/courses.js';

describe('pre-race flyover', () => {
  it('every course gets a crane shot over the grid plus two more shots, ~7-8 s in total', () => {
    for (const c of COURSES) {
      const plan = flyoverShotPlan(c);
      expect(plan, c.id).toHaveLength(3);
      expect(plan[0].kind).toBe('crane');
      const total = plan.reduce((s, p) => s + p.dur, 0);
      expect(total).toBeGreaterThan(6.5);
      expect(total).toBeLessThan(8.5);
      for (const p of plan) if (p.u !== undefined) expect(p.u >= 0 && p.u < 1, c.id).toBe(true);
    }
  });
  it('shows each course\'s signature feature when it has one', () => {
    const bh = COURSES.find((c) => c.spiralBlackHole);
    expect(signatureShots(bh)[0].kind).toBe('orbit');
    const harbour = COURSES.find((c) => c.drawbridge);
    expect(flyoverShotPlan(harbour).some((s) => Math.abs(s.u - (harbour.drawbridge.gapU - 0.035)) < 1e-6)).toBe(true);
  });
  it('eases in and out', () => {
    expect(easeInOut(0)).toBe(0);
    expect(easeInOut(1)).toBe(1);
    expect(easeInOut(0.5)).toBeCloseTo(0.5);
  });
});
