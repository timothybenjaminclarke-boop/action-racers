import { describe, it, expect } from 'vitest';
import { COURSES, GRAND_PRIXS } from '../src/data/courses.js';
import { CAR_SCHEMES } from '../src/data/vehicles.js';
import { POWERUPS } from '../src/data/powerups.js';

describe('Pre-Launch Data Schema & Integrity Verification', () => {
  it('ensures every course has canonical name, shortName, issueLabel, theme, and valid geometry', () => {
    expect(COURSES.length).toBe(16);
    for (const c of COURSES) {
      expect(typeof c.id).toBe('string');
      expect(typeof c.name).toBe('string');
      expect(c.name.length).toBeGreaterThan(2);
      expect(typeof c.shortName).toBe('string');
      expect(c.shortName.length).toBeGreaterThan(2);
      expect(typeof c.issueLabel).toBe('string');
      expect(c.issueLabel).toMatch(/^ISSUE #/);
      expect(typeof c.theme).toBe('string');
      expect(c.width).toBeGreaterThan(10);
      expect(c.samples).toBeGreaterThanOrEqual(240);
    }
  });

  it('ensures Phantom Zone boostPads do not overlap voidPits', () => {
    const phantom = COURSES.find((c) => c.id === 'phantom');
    expect(phantom).toBeDefined();
    for (const pad of phantom.boostPads) {
      for (const pit of phantom.voidPits) {
        let du = Math.abs(pad.u - pit.u);
        if (du > 0.5) du = 1 - du;
        const overlapU = du < pit.halfU;
        const overlapLat = Math.abs(pad.lat - pit.lat) < pit.halfW + 1.5;
        expect(overlapU && overlapLat).toBe(false);
      }
    }
  });

  it('ensures all 4 Grand Prix cups map cleanly to all 16 courses and 13 cars have valid tierSlot', () => {
    expect(GRAND_PRIXS.length).toBe(4);
    const seenCourses = new Set();
    for (const gp of GRAND_PRIXS) {
      expect(gp.courseIndices.length).toBe(4);
      for (const idx of gp.courseIndices) {
        expect(idx).toBeGreaterThanOrEqual(0);
        expect(idx).toBeLessThan(COURSES.length);
        seenCourses.add(idx);
      }
    }
    expect(seenCourses.size).toBe(16);

    expect(CAR_SCHEMES.length).toBe(13);
    for (const car of CAR_SCHEMES) {
      expect(typeof car.tier).toBe('number');
      expect(typeof car.tierSlot).toBe('number');
      expect(car.stats.topSpeedMult).toBeGreaterThan(0.5);
    }

    expect(POWERUPS.length).toBe(8);
  });
});
