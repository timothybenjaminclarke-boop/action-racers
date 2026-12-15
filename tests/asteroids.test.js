import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { COURSES } from '../src/data/courses.js';
import { buildRingLayout, crossTangent, RING_LAYOUT } from '../src/utils/asteroidRingMath.js';
import { inZone, minClearSpeed, FREE_JUMP } from '../src/utils/foundryMath.js';

const course = COURSES.find((c) => c.id === 'asteroids');
const lay = buildRingLayout();
const halfW = course.width / 2;
const curve = new THREE.CatmullRomCurve3(course.controlPoints, true, 'catmullrom', 0.5);
const L = curve.getLength();
const N = 2000;
const pts = Array.from({ length: N }, (_, i) => curve.getPointAt(i / N));
const tans = Array.from({ length: N }, (_, i) => curve.getTangentAt(i / N));
const inAnyGap = (u) => course.crossoverJumps.some((j) => inZone({ start: j.gapStart, end: j.gapEnd }, u) >= 0);

describe('Asteroid Slalom ring layout', () => {
  it('cross tangents touch both rings and head from one to the other', () => {
    const t = crossTangent({ x: 0, z: 0 }, { x: 200, z: 30 }, 70, 1);
    expect(Math.hypot(t.ta.x, t.ta.z)).toBeCloseTo(70, 6);
    expect(Math.hypot(t.tb.x - 200, t.tb.z - 30)).toBeCloseTo(70, 6);
    // travel direction is perpendicular to the radius at both ends
    expect(t.dir.x * t.ta.x + t.dir.z * t.ta.z).toBeCloseTo(0, 6);
    expect(t.dir.x * (t.tb.x - 200) + t.dir.z * (t.tb.z - 30)).toBeCloseTo(0, 6);
  });

  it('is a normal-length lap that the spline follows closely', () => {
    expect(L).toBeGreaterThan(2100);
    expect(L).toBeLessThan(2900);
    expect(Math.abs(L - lay.length) / lay.length).toBeLessThan(0.01);
  });

  it('runs on every planet ring, alternating sides of the road (a slalom)', () => {
    expect(course.ringPlanets).toHaveLength(RING_LAYOUT.planets.length);
    course.ringPlanets.forEach((pl, i) => {
      // middle of the ring arc: on the ring, and the planet is on the side the data says
      const u = (pl.arc.start + pl.arc.end) / 2;
      const k = Math.floor(u * N);
      const p = pts[k];
      expect(Math.hypot(p.x - pl.x, p.z - pl.z)).toBeGreaterThan(RING_LAYOUT.roadRadius - 3);
      expect(Math.hypot(p.x - pl.x, p.z - pl.z)).toBeLessThan(RING_LAYOUT.roadRadius + 3);
      const right = new THREE.Vector3().crossVectors(tans[k], new THREE.Vector3(0, 1, 0)).normalize();
      const toPlanet = new THREE.Vector3(pl.x - p.x, 0, pl.z - p.z);
      expect(Math.sign(toPlanet.dot(right))).toBe(pl.side);
      expect(pl.side).toBe(i % 2 === 0 ? 1 : -1);
    });
  });

  it('never runs the road into a planet, and keeps separate parts of the lap apart', () => {
    for (const pl of course.ringPlanets) {
      for (const p of pts) {
        expect(Math.hypot(p.x - pl.x, p.y - pl.y, p.z - pl.z)).toBeGreaterThan(pl.r + halfW + 20);
      }
    }
    // Any two points more than 150 m apart along the lap are a full road width apart in space
    const step = 8;
    for (let i = 0; i < N; i += step) {
      for (let j = i + step; j < N; j += step) {
        const along = Math.min(j - i, N - (j - i)) * (L / N);
        if (along < 150) continue;
        expect(pts[i].distanceTo(pts[j])).toBeGreaterThan(course.width + 6);
      }
    }
  });

  it('has gentle grades and no corner tighter than the ring radius', () => {
    let maxGrade = 0;
    for (let i = 0; i < N; i++) maxGrade = Math.max(maxGrade, Math.abs(tans[i].y));
    expect(maxGrade).toBeLessThan(0.3);
    const d = 12; // samples
    let minR = Infinity;
    for (let i = 0; i < N; i++) {
      const a = tans[(i - d + N) % N];
      const b = tans[(i + d) % N];
      const ang = Math.acos(Math.min(1, a.dot(b)));
      if (ang > 1e-4) minR = Math.min(minR, ((2 * d) * (L / N)) / ang);
    }
    expect(minR).toBeGreaterThan(RING_LAYOUT.roadRadius * 0.85);
  });

  it('jumps every link but the start bridge, with the gap inside the flight and clear of the rings', () => {
    expect(course.crossoverJumps).toHaveLength(RING_LAYOUT.planets.length - 1);
    for (const j of course.crossoverJumps) {
      expect(j.takeoffU).toBeLessThan(j.gapStart);
      expect(j.gapStart).toBeLessThan(j.gapEnd);
      expect(j.gapEnd).toBeLessThan(j.landU);
      // a real gap (tens of metres) that a racing car clears and a crawling one doesn't
      const gapM = (j.gapEnd - j.gapStart) * L;
      expect(gapM).toBeGreaterThan(35);
      expect(minClearSpeed(gapM)).toBeGreaterThan(28);
      expect(minClearSpeed(gapM)).toBeLessThan(48); // top speed without boost is ~56
      // a design-speed car touches down on solid road before the next ring starts curving away
      expect(j.gapEnd + FREE_JUMP.landPastGapM / L).toBeLessThan(j.landU + 0.02);
      // no jump overlaps a ring arc
      for (const pl of course.ringPlanets) {
        expect(j.takeoffU >= pl.arc.end || j.landU <= pl.arc.start).toBe(true);
      }
    }
    // start/finish line and the grid behind it are on solid road
    for (let u = -0.04; u <= 0.01; u += 0.002) expect(inAnyGap(u)).toBe(false);
  });

  it('keeps boost pads and item rows on solid road', () => {
    for (const pad of course.boostPads) expect(inAnyGap(pad.u)).toBe(false);
    for (const u of course.itemRows) expect(inAnyGap(u)).toBe(false);
    for (const ra of course.rollingAsteroids) expect(inAnyGap(ra.u)).toBe(false);
  });

  it('has a drift slalom zone on every ring, on the planet side', () => {
    expect(course.driftZones).toHaveLength(course.ringPlanets.length);
    course.driftZones.forEach((dz, i) => {
      const pl = course.ringPlanets[i];
      expect(dz.side).toBe(pl.side);
      expect(dz.start).toBeGreaterThan(pl.arc.start);
      expect(dz.end).toBeLessThan(pl.arc.end);
    });
    // drift zone ends must not hit the "within one lap" wrap logic: keep them in 0..1
    for (const dz of course.driftZones) {
      expect(dz.start).toBeGreaterThanOrEqual(0);
      expect(dz.end).toBeLessThanOrEqual(1);
    }
  });
});
