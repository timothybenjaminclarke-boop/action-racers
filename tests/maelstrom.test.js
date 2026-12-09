import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { COURSES, GRAND_PRIXS } from '../src/data/courses.js';
import {
  zoneProgress,
  vortexPullSpeed,
  funnelBank,
  funnelBand,
  gradeEffects,
  climbBleed,
} from '../src/utils/maelstromMath.js';

const course = COURSES.find((c) => c.id === 'maelstrom');
const m = course.maelstrom;

// Sample the layout exactly like the game does (closed centripetal Catmull-Rom, arc-length u)
const curve = new THREE.CatmullRomCurve3(course.controlPoints, true, 'catmullrom', 0.5);
const N = 1400;
const pts = Array.from({ length: N }, (_, i) => curve.getPointAt(i / N));
const tans = Array.from({ length: N }, (_, i) => curve.getTangentAt(i / N));
const idx = (u) => Math.floor((((u % 1) + 1) % 1) * N) % N;
const grade = (i) => tans[i].y / Math.hypot(tans[i].x, tans[i].z);
const inwardSign = (i) => {
  const t = tans[i];
  const right = new THREE.Vector3().crossVectors(t, new THREE.Vector3(0, 1, 0)).normalize();
  return right.x * (m.center.x - pts[i].x) + right.z * (m.center.z - pts[i].z) >= 0 ? 1 : -1;
};

describe('Maelstrom layout', () => {
  it('replaces Galactic Warpway in the same Cosmic Cup slot', () => {
    expect(COURSES.find((c) => c.id === 'space')).toBeUndefined();
    expect(COURSES.indexOf(course)).toBe(4);
    expect(GRAND_PRIXS.find((g) => g.id === 'cosmic').courseIndices).toContain(4);
  });

  it('is a normal-length lap with no turn tighter than ~38 m', () => {
    const L = curve.getLength();
    expect(L).toBeGreaterThan(2300);
    expect(L).toBeLessThan(2800);
    let minR = Infinity;
    for (let i = 0; i < N; i++) {
      const a = pts[(i - 3 + N) % N];
      const b = pts[i];
      const c = pts[(i + 3) % N];
      const ab = Math.hypot(b.x - a.x, b.z - a.z);
      const bc = Math.hypot(c.x - b.x, c.z - b.z);
      const ac = Math.hypot(c.x - a.x, c.z - a.z);
      const cross = Math.abs((b.x - a.x) * (c.z - b.z) - (b.z - a.z) * (c.x - b.x));
      if (cross > 1e-9) minR = Math.min(minR, (ab * bc * ac) / (2 * cross));
    }
    expect(minR).toBeGreaterThan(38);
  });

  it('keeps stacked spiral turns and the tunnel at least 12 m apart vertically', () => {
    const skip = Math.ceil(150 / (curve.getLength() / N));
    let worst = Infinity;
    for (let i = 0; i < N; i += 2) {
      for (let j = i + skip; j < N; j += 2) {
        if (N - (j - i) < skip) continue;
        const h = Math.hypot(pts[i].x - pts[j].x, pts[i].z - pts[j].z);
        if (h < 40) worst = Math.min(worst, Math.abs(pts[i].y - pts[j].y));
      }
    }
    expect(worst).toBeGreaterThan(12);
  });

  it('funnel zone covers the spiral, which always turns the same way and goes downhill', () => {
    const s = idx(m.funnel.start + 0.01);
    const e = idx(m.funnel.end - 0.01);
    const side = inwardSign(s);
    for (let i = s; i <= e; i++) {
      expect(inwardSign(i)).toBe(side);
      expect(grade(i)).toBeLessThan(0.01);
    }
    expect(pts[e].y).toBeLessThan(m.bottomY + 12);
    expect(pts[s].y).toBeGreaterThan(m.rimY - 10);
  });

  it('climb zone holds the steep part (and nowhere else is that steep)', () => {
    let maxIn = 0;
    let maxOut = 0;
    for (let i = 0; i < N; i++) {
      const g = Math.abs(grade(i));
      if (zoneProgress(m.climb, i / N) >= 0) maxIn = Math.max(maxIn, g);
      else maxOut = Math.max(maxOut, g);
    }
    expect(maxIn).toBeGreaterThan(0.17);
    expect(maxIn).toBeLessThan(0.23);
    expect(maxOut).toBeLessThan(0.15);
  });

  it('puts every funnel boost pad on the outer high line', () => {
    const halfW = course.width / 2;
    const funnelPads = course.boostPads.filter((p) => zoneProgress(m.funnel, p.u) >= 0);
    expect(funnelPads.length).toBeGreaterThan(2);
    for (const p of funnelPads) {
      expect(funnelBand(m, p.lat, inwardSign(idx(p.u)), halfW)).toBe('high');
    }
    for (const p of course.boostPads) expect(zoneProgress(m.climb, p.u)).toBe(-1);
  });
});

describe('Maelstrom math', () => {
  const tm = { ...m, funnel: { start: 0.9, end: 0.2 } };

  it('handles zones that wrap past the finish line', () => {
    expect(zoneProgress(tm.funnel, 0.9)).toBeCloseTo(0);
    expect(zoneProgress(tm.funnel, 0.05)).toBeCloseTo(0.5);
    expect(zoneProgress(tm.funnel, 0.5)).toBe(-1);
  });

  it('pull and bank grow with depth and fade to zero at the zone ends', () => {
    expect(vortexPullSpeed(m, m.funnel.start)).toBeCloseTo(0);
    expect(vortexPullSpeed(m, m.funnel.end)).toBeCloseTo(0, 3);
    const early = vortexPullSpeed(m, m.funnel.start + 0.1);
    const late = vortexPullSpeed(m, m.funnel.end - 0.1);
    expect(late).toBeGreaterThan(early);
    expect(late).toBeLessThanOrEqual(m.pullMax);
    expect(funnelBank(m, m.funnel.end - 0.1)).toBeGreaterThan(funnelBank(m, m.funnel.start + 0.1));
    expect(vortexPullSpeed(m, m.climb.start)).toBe(0);
  });

  it('classifies drain lip, high line and middle by side of the funnel', () => {
    expect(funnelBand(m, 12, 1, 14)).toBe('drain');
    expect(funnelBand(m, -12, 1, 14)).toBe('high');
    expect(funnelBand(m, 12, -1, 14)).toBe('high');
    expect(funnelBand(m, 0, 1, 14)).toBe('mid');
  });

  it('climbs slow you, descents speed you up, flat does nothing', () => {
    const flat = gradeEffects(m, 0);
    expect(flat.accel).toBeCloseTo(0);
    expect(flat.topSpeedMult).toBe(1);
    expect(flat.topSpeedAdd).toBe(0);
    const up = gradeEffects(m, 0.2);
    expect(up.accel).toBeLessThan(0);
    expect(up.topSpeedMult).toBeLessThan(0.8);
    const down = gradeEffects(m, -0.07);
    expect(down.accel).toBeGreaterThan(0);
    expect(down.topSpeedAdd).toBeGreaterThan(0);
  });

  it('carried speed bleeds off gradually on the climb, never below the cap', () => {
    const after1s = climbBleed(m, 80, 40, 1);
    expect(after1s).toBeLessThan(80);
    expect(after1s).toBeGreaterThan(60);
    expect(climbBleed(m, 41, 40, 1)).toBe(40);
    expect(climbBleed(m, 30, 40, 1)).toBe(30);
  });
});
