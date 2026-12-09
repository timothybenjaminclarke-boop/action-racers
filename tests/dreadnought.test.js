import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { COURSES, GRAND_PRIXS } from '../src/data/courses.js';
import { RETIRED_COURSES } from '../archive/retired-tracks.js';
import {
  inZone,
  doorState,
  doorBlocks,
  doorOpenOnArrival,
  crossesLine,
  wallState,
  wallHalfWidth,
  DOOR_MOVE,
} from '../src/utils/dreadnoughtMath.js';
import { jumpProgress } from '../src/utils/foundryMath.js';

const course = COURSES.find((c) => c.id === 'dreadnought');
const old = RETIRED_COURSES.find((c) => c.id === 'starbattle');
const D = course.dreadnought;
const curve = new THREE.CatmullRomCurve3(course.controlPoints, true, 'catmullrom', 0.5);
const oldCurve = new THREE.CatmullRomCurve3(old.controlPoints, true, 'catmullrom', 0.5);
const L = curve.getLength();
const L0 = oldCurve.getLength();

describe('Dreadnought Run layout', () => {
  it('replaces Star-Fleet Clash in the same Infinity Cup slot', () => {
    expect(COURSES.find((c) => c.id === 'starbattle')).toBeUndefined();
    expect(COURSES.indexOf(course)).toBe(15);
    expect(GRAND_PRIXS.find((g) => g.id === 'infinity').courseIndices).toContain(15);
  });

  it('keeps the start: same grid, start straight and first sector, same run-in to the line', () => {
    // Compare the spline segments themselves (control points 0->1->2 and last->0)
    const n = course.controlPoints.length;
    const n0 = old.controlPoints.length;
    for (let k = 0; k <= 40; k++) {
      const local = (k / 40) * 2; // segments 0-1 and 1-2
      expect(curve.getPoint(local / n).distanceTo(oldCurve.getPoint(local / n0))).toBeLessThan(0.01);
    }
    // The run-in (where the grid sits) stays within a car width of the old road for 40 m
    const oldPts = Array.from({ length: 4000 }, (_, i) => oldCurve.getPoint(i / 4000));
    for (let back = 0; back <= 40; back += 10) {
      const p = curve.getPointAt(1 - back / L);
      const off = Math.min(...oldPts.map((q) => q.distanceTo(p)));
      expect(off).toBeLessThan(1.5);
    }
    expect(L0).toBeGreaterThan(0);
  });

  it('start-sector hazards keep their old world positions', () => {
    const near = (u, uOld) => curve.getPointAt(u).distanceTo(oldCurve.getPointAt(uOld));
    expect(near(course.battleSweeps[0].u, 0.075)).toBeLessThan(3);
    expect(near(course.orbitalStrikes[0].u, 0.11)).toBeLessThan(3);
  });

  it('is a normal lap: length, corners and grades', () => {
    expect(L).toBeGreaterThan(2300);
    expect(L).toBeLessThan(3100);
    const N = 1400;
    const s = Array.from({ length: N }, (_, i) => curve.getPointAt(i / N));
    let minR = Infinity;
    for (let i = 0; i < N; i++) {
      const a = s[(i - 3 + N) % N];
      const b = s[i];
      const c = s[(i + 3) % N];
      const cr = Math.abs((b.x - a.x) * (c.z - b.z) - (b.z - a.z) * (c.x - b.x));
      if (cr > 1e-9) minR = Math.min(minR, (Math.hypot(b.x - a.x, b.z - a.z) * Math.hypot(c.x - b.x, c.z - b.z) * Math.hypot(c.x - a.x, c.z - a.z)) / (2 * cr));
      expect(Math.abs((c.y - a.y) / Math.hypot(c.x - a.x, c.z - a.z))).toBeLessThan(0.1);
    }
    expect(minR).toBeGreaterThan(60);
  });

  it('puts each blast door inside its fork after the lanes have separated', () => {
    for (const d of D.doors) {
      const sp = course.splits[d.splitIdx];
      const localT = (d.u - sp.start) / (sp.end - sp.start);
      expect(localT).toBeGreaterThan(0.24);
      expect(localT).toBeLessThan(0.6);
      expect([-1, 1]).toContain(d.side);
      expect(inZone(D.hull, d.u)).toBeGreaterThanOrEqual(0);
    }
  });

  it('service-lane pads are on the side without a door', () => {
    for (const d of D.doors) {
      const sp = course.splits[d.splitIdx];
      const pads = course.boostPads.filter((p) => inZone(sp, p.u) >= 0);
      expect(pads.length).toBeGreaterThan(0);
      for (const p of pads) expect(Math.sign(p.lat)).toBe(-d.side);
    }
  });

  it('keeps walls, hangar and zero-G inside the hull and away from the forks', () => {
    const zones = [...D.trenchWalls, D.hangar, D.zeroG];
    for (const z of zones) {
      expect(inZone(D.hull, z.start)).toBeGreaterThanOrEqual(0);
      expect(inZone(D.hull, z.end)).toBeGreaterThanOrEqual(0);
      for (const sp of course.splits) {
        expect(inZone(sp, z.start)).toBe(-1);
        expect(inZone(sp, z.end)).toBe(-1);
      }
    }
  });

  it('the escape jump leaves after the hull and pads/items stay out of its arc', () => {
    const j = course.crossoverJumps[0];
    expect(j.takeoffU).toBeGreaterThanOrEqual(D.hull.end);
    for (const pad of course.boostPads) expect(jumpProgress(j, pad.u)).toBe(-1);
    for (const row of course.itemRows) expect(jumpProgress(j, row)).toBe(-1);
  });
});

describe('Dreadnought Run math', () => {
  const d = { u: 0.3, period: 7, openFor: 3.6, warnFor: 1.5, offset: 0 };

  it('doors run open -> countdown -> closing -> shut -> opening on the race clock', () => {
    expect(doorState(d, 0.5).phase).toBe('open');
    expect(doorState(d, 3.0).phase).toBe('warn');
    expect(doorState(d, 3.0).secsToClose).toBeCloseTo(0.6);
    expect(doorState(d, 3.6 + DOOR_MOVE / 2).phase).toBe('closing');
    expect(doorState(d, 5.0).phase).toBe('shut');
    expect(doorState(d, 7 - DOOR_MOVE / 2).phase).toBe('opening');
    expect(doorBlocks(d, 5.0)).toBe(true);
    expect(doorBlocks(d, 1.0)).toBe(false);
    expect(doorState(d, 7.5).phase).toBe('open');
  });

  it('predicts whether the door will still be open when you get there', () => {
    expect(doorOpenOnArrival(d, 0, 1.0)).toBe(true);
    expect(doorOpenOnArrival(d, 2.0, 1.4)).toBe(false); // arrives 0.2 s before it shuts
    expect(doorOpenOnArrival(d, 2.0, 3.0)).toBe(false); // arrives while shut
    expect(doorOpenOnArrival(d, 4.5, 2.6)).toBe(true); // arrives after it reopened
  });

  it('door line crossing is forward-only', () => {
    expect(crossesLine(0.3, 0.299, 0.301)).toBe(true);
    expect(crossesLine(0.3, 0.301, 0.299)).toBe(false);
    expect(crossesLine(0.0, 0.999, 0.001)).toBe(true);
  });

  it('trench walls squeeze the road to single file and open again', () => {
    const w = { start: 0.36, end: 0.43, period: 9, offset: 0, openFor: 4.2, warnFor: 1.2, closedFor: 2.6, closedHalf: 3 };
    expect(wallHalfWidth(w, 1, 14)).toBe(14);
    expect(wallState(w, 3.5).phase).toBe('warn');
    expect(wallHalfWidth(w, 6, 14)).toBeCloseTo(3);
    expect(wallState(w, 6).phase).toBe('closed');
    expect(wallHalfWidth(w, 8.9, 14)).toBe(14);
  });
});
