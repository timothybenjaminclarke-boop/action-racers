import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { COURSES, GRAND_PRIXS } from '../src/data/courses.js';
import {
  du,
  inZone,
  jumpProgress,
  jumpHeight,
  crossesTakeoff,
  inGap,
  landingGrade,
  pistonPhase,
  crushes,
  secondsUntilSlam,
  saferSide,
  safeSideForWindow,
  conveyorPush,
  onSlag,
  PISTON_TIMING,
} from '../src/utils/foundryMath.js';

const course = COURSES.find((c) => c.id === 'foundry');
const halfW = course.width / 2;
const curve = new THREE.CatmullRomCurve3(course.controlPoints, true, 'catmullrom', 0.5);
const L = curve.getLength();
const N = 1400;
const pts = Array.from({ length: N }, (_, i) => curve.getPointAt(i / N));
const tans = Array.from({ length: N }, (_, i) => curve.getTangentAt(i / N));
const idx = (u) => Math.floor((((u % 1) + 1) % 1) * N) % N;
const inAnyGap = (u, pad = 0) => course.crossoverJumps.some((j) => inZone({ start: j.gapStart - pad, end: j.gapEnd + pad }, u) >= 0);
const inAnyArc = (u) => course.crossoverJumps.some((j) => jumpProgress(j, u) >= 0);

describe('Crossfire Foundry layout', () => {
  it('replaces Apokolips Forge in the same Titan Cup slot', () => {
    expect(COURSES.find((c) => c.id === 'apokolips')).toBeUndefined();
    expect(COURSES.indexOf(course)).toBe(8);
    expect(GRAND_PRIXS.find((g) => g.id === 'titan').courseIndices).toContain(8);
  });

  it('is a normal-length lap with gentle grades and no corner tighter than 40 m', () => {
    expect(L).toBeGreaterThan(2300);
    expect(L).toBeLessThan(2700);
    let minR = Infinity;
    let maxGrade = 0;
    for (let i = 0; i < N; i++) {
      const a = pts[(i - 3 + N) % N];
      const b = pts[i];
      const c = pts[(i + 3) % N];
      const cross = Math.abs((b.x - a.x) * (c.z - b.z) - (b.z - a.z) * (c.x - b.x));
      if (cross > 1e-9) {
        const R = (Math.hypot(b.x - a.x, b.z - a.z) * Math.hypot(c.x - b.x, c.z - b.z) * Math.hypot(c.x - a.x, c.z - a.z)) / (2 * cross);
        minR = Math.min(minR, R);
      }
      maxGrade = Math.max(maxGrade, Math.abs(tans[i].y / Math.hypot(tans[i].x, tans[i].z)));
    }
    expect(minR).toBeGreaterThan(40);
    expect(maxGrade).toBeLessThan(0.13);
  });

  it('only overlaps itself at the three crossings, where the jump gaps cover the lower road', () => {
    const skip = Math.ceil(150 / (L / N));
    let crossings = 0;
    for (let i = 0; i < N; i += 2) {
      for (let j = i + skip; j < N; j += 2) {
        if (N - (j - i) < skip) continue;
        const h = Math.hypot(pts[i].x - pts[j].x, pts[i].z - pts[j].z);
        if (h >= 40) continue;
        // Close in plan: must be stacked, upper strand must be a gap if the roads actually overlap
        expect(Math.abs(pts[i].y - pts[j].y)).toBeGreaterThan(12);
        if (h < halfW * 2) {
          const upper = pts[i].y > pts[j].y ? i : j;
          if (h < halfW + 2) expect(inAnyGap(upper / N, 0.012)).toBe(true);
          crossings++;
        }
      }
    }
    expect(crossings).toBeGreaterThan(0);
    // The centre point of each gap sits right above the other strand
    for (const j of course.crossoverJumps) {
      const m = pts[idx((j.gapStart + j.gapEnd) / 2)];
      let best = Infinity;
      let bestY = 0;
      for (let i = 0; i < N; i++) {
        if (Math.abs(du(i / N, (j.gapStart + j.gapEnd) / 2)) < 0.06) continue;
        const d = Math.hypot(pts[i].x - m.x, pts[i].z - m.z);
        if (d < best) { best = d; bestY = pts[i].y; }
      }
      expect(best).toBeLessThan(6);
      expect(m.y - bestY).toBeGreaterThan(12);
    }
  });

  it('every jump arc starts before its gap and lands after it', () => {
    for (const j of course.crossoverJumps) {
      expect(jumpProgress(j, j.gapStart)).toBeGreaterThan(0.1);
      expect(jumpProgress(j, j.gapEnd)).toBeLessThan(0.9);
      expect(jumpHeight(j, jumpProgress(j, j.gapStart))).toBeGreaterThan(3);
    }
  });

  it('puts pistons on the 2nd and 3rd landings and slag on the outside of corners', () => {
    const landings = course.crossoverJumps.map((j) => j.landU);
    for (const p of course.pistons) {
      expect(landings.some((l) => Math.abs(du(p.start, l)) < 0.006)).toBe(true);
    }
    for (const sl of course.slagStrips) {
      const i = idx((sl.start + sl.end) / 2);
      const t = tans[i];
      const right = new THREE.Vector3().crossVectors(t, new THREE.Vector3(0, 1, 0)).normalize();
      const a = pts[(i - 20 + N) % N];
      const c = pts[(i + 20) % N];
      const toCentre = new THREE.Vector3().addVectors(a, c).multiplyScalar(0.5).sub(pts[i]);
      expect(Math.sign(right.dot(toCentre))).toBe(-sl.side);
    }
  });

  it('keeps boost pads and item rows out of the jump arcs and off the slag', () => {
    for (const pad of course.boostPads) {
      expect(inAnyArc(pad.u)).toBe(false);
      for (const sl of course.slagStrips) expect(onSlag(sl, pad.u, pad.lat, halfW)).toBe(false);
    }
    for (const row of course.itemRows) expect(inAnyArc(row)).toBe(false);
  });
});

describe('Crossfire Foundry math', () => {
  const j = { takeoffU: 0.98, landU: 0.03, height: 8, gapStart: 0.99, gapEnd: 0.01 };

  it('jumps wrap past the finish line and arc from 0 back to 0', () => {
    expect(jumpProgress(j, 0.005)).toBeCloseTo(0.5);
    expect(jumpHeight(j, 0.5)).toBeCloseTo(8);
    expect(jumpHeight(j, 0)).toBe(0);
    expect(inGap(j, 0.0)).toBe(true);
    expect(inGap(j, 0.02)).toBe(false);
    expect(crossesTakeoff(j, 0.979, 0.981)).toBe(true);
    expect(crossesTakeoff(j, 0.981, 0.979)).toBe(false);
  });

  it('grades landings by how straight you are', () => {
    expect(landingGrade(0.02)).toBe('clean');
    expect(landingGrade(-0.15)).toBe('ok');
    expect(landingGrade(0.4)).toBe('skid');
  });

  it('pistons warn, slam, rise and idle on a fixed cycle', () => {
    const p = { start: 0.5, end: 0.52, side: 1, period: 3.2, offset: 0 };
    expect(pistonPhase(p, 0.1).phase).toBe('warn');
    expect(pistonPhase(p, PISTON_TIMING.warn + 0.3).phase).toBe('slam');
    expect(pistonPhase(p, PISTON_TIMING.warn + PISTON_TIMING.slam + 0.1).phase).toBe('rise');
    expect(pistonPhase(p, 3.0).phase).toBe('idle');
    expect(pistonPhase(p, 3.2 + 0.1).phase).toBe('warn');
    expect(secondsUntilSlam(p, 0)).toBeCloseTo(PISTON_TIMING.warn);
    expect(secondsUntilSlam(p, PISTON_TIMING.warn + 0.1)).toBe(0);
  });

  it('crushes only on its own half and only while slamming; the centre line is not safe', () => {
    const p = { start: 0.5, end: 0.52, side: 1, period: 3.2, offset: 0 };
    const t = PISTON_TIMING.warn + 0.3;
    expect(crushes(p, t, 0.51, 6)).toBe(true);
    expect(crushes(p, t, 0.51, -6)).toBe(false);
    expect(crushes(p, t, 0.51, 0)).toBe(true);
    expect(crushes(p, 0.1, 0.51, 6)).toBe(false);
    expect(crushes(p, t, 0.55, 6)).toBe(false);
  });

  it('the advised side stays clear for the whole time under the pistons', () => {
    const pair = course.pistons.slice(0, 2);
    let crushed = 0;
    for (let arrive = 0; arrive < 6.4; arrive += 0.1) {
      const leave = arrive + 0.6;
      const side = safeSideForWindow(pair, arrive, leave);
      const p = pair.find((q) => q.side === side);
      for (let t = arrive; t <= leave; t += 0.02) if (crushes(p, t, p.start + 0.005, side * 7)) { crushed++; break; }
    }
    expect(crushed).toBe(0);
  });

  it('alternating pistons always leave one side safer', () => {
    const pair = course.pistons.slice(0, 2);
    for (let t = 0; t < 6.4; t += 0.2) {
      const side = saferSide(pair, t);
      const p = pair.find((q) => q.side === side);
      expect(pistonPhase(p, t).phase).not.toBe('slam');
    }
  });

  it('conveyors push sideways, ease in, and ease off near the wall they push toward', () => {
    const c = { start: 0.3, end: 0.35, dir: 1, strength: 6 };
    expect(conveyorPush(c, 0.325, 0, 14)).toBeCloseTo(6);
    expect(conveyorPush(c, 0.301, 0, 14)).toBeLessThan(2);
    expect(conveyorPush(c, 0.325, 13.5, 14)).toBeLessThan(1);
    expect(conveyorPush(c, 0.325, -13.5, 14)).toBeCloseTo(6);
    expect(conveyorPush(c, 0.4, 0, 14)).toBe(0);
  });
});
