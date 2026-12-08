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

  it('ensures boostPads never overlap voidPits on any course that has pits', () => {
    // (Phantom Nexus, the original pit course, is retired to archive/retired-tracks.js)
    for (const course of COURSES.filter((c) => c.voidPits && c.voidPits.length)) {
    for (const pad of course.boostPads) {
      for (const pit of course.voidPits) {
        let du = Math.abs(pad.u - pit.u);
        if (du > 0.5) du = 1 - du;
        const overlapU = du < pit.halfU;
        const overlapLat = Math.abs(pad.lat - pit.lat) < pit.halfW + 1.5;
        expect(overlapU && overlapLat).toBe(false);
      }
    }
    }
  });

  it('ensures all 4 Grand Prix cups map cleanly to all 16 courses and 17 cars (4 leagues x 4 + ultimate) have valid tierSlot', () => {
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

    expect(CAR_SCHEMES.length).toBe(17);
    for (const car of CAR_SCHEMES) {
      expect(typeof car.tier).toBe('number');
      expect(typeof car.tierSlot).toBe('number');
      expect(car.stats.topSpeedMult).toBeGreaterThan(0.5);
    }

    expect(POWERUPS.length).toBe(8);
  });
});

describe('Six-car races', async () => {
  const { RACER_DEFS, MAX_RACERS } = await import('../src/data/vehicles.js');
  const { GP_POINTS_BY_RANK } = await import('../src/data/courses.js');
  it('has six uniquely named racers and points for every finishing place', () => {
    expect(MAX_RACERS).toBe(6);
    expect(new Set(RACER_DEFS.map((d) => d.id)).size).toBe(6);
    expect(GP_POINTS_BY_RANK.length).toBe(6);
    for (let k = 1; k < GP_POINTS_BY_RANK.length; k++) {
      expect(GP_POINTS_BY_RANK[k]).toBeLessThan(GP_POINTS_BY_RANK[k - 1]);
    }
  });
});
