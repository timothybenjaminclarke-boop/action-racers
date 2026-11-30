import { describe, it, expect } from 'vitest';
import {
  computePortalWarpProgressBonus,
  isForwardSegmentBoundaryCrossing,
  shouldPumpHalfPipe,
  applyDtFriction,
  isInsideVoidPit,
  didCrossFinishLine,
} from '../src/utils/physicsMath.js';

describe('Core Gameplay Physics & Regression Guards', () => {
  it('fixes Galactic Warpway 4th-lap bug: 3 laps x 4 warps reach >= 3.0 totalProgress', () => {
    // 4 segments, portal triggers at segBoundary - 1.8/640, arrives at newSeg/4 + 0.007
    const numSegs = 4;
    const TRACK_SAMPLES = 640;
    let totalProgress = 0;

    for (let lap = 0; lap < 3; lap++) {
      for (let seg = 0; seg < numSegs; seg++) {
        const startU = seg / numSegs + 0.007;
        const portalPlaneU = (seg + 1) / numSegs - 1.8 / TRACK_SAMPLES;
        const destU = (((seg + 1) % numSegs) / numSegs) + 0.007;
        // Normal driving distance along this street
        totalProgress += (portalPlaneU - startU);
        // Portal warp progress bonus
        totalProgress += computePortalWarpProgressBonus(portalPlaneU, destU);
      }
    }

    expect(totalProgress).toBeGreaterThanOrEqual(2.999);
    expect(Math.floor(totalProgress + 0.08)).toBe(3);
  });

  it('blocks backward reverse-warp skip on Galactic Warpway', () => {
    expect(isForwardSegmentBoundaryCrossing(0, 1, 4, 65)).toBe(true);
    expect(isForwardSegmentBoundaryCrossing(3, 0, 4, 65)).toBe(true);
    // Reversing backward from seg 1 into seg 0 must NOT warp forward!
    expect(isForwardSegmentBoundaryCrossing(1, 0, 4, -12)).toBe(false);
    expect(isForwardSegmentBoundaryCrossing(0, 3, 4, -8)).toBe(false);
    expect(isForwardSegmentBoundaryCrossing(0, 1, 4, 0)).toBe(false);
  });

  it('keeps Fortress Half-Pipe pump consistent across 60Hz, 120Hz, 144Hz, and 240Hz', () => {
    const descentRate = 3.2; // m/s (above 2.4 m/s threshold)
    for (const hz of [60, 120, 144, 240]) {
      const dt = 1 / hz;
      const currElev = 3.0 - descentRate * dt;
      expect(shouldPumpHalfPipe(3.0, currElev, dt, 48)).toBe(true);
    }
    // Gentle descent below threshold should not trigger at any refresh rate
    expect(shouldPumpHalfPipe(3.0, 3.0 - 1.0 / 60, 1 / 60, 48)).toBe(false);
  });

  it('keeps guardrail friction dt-independent across 60Hz and 144Hz', () => {
    let speed60 = 80;
    for (let i = 0; i < 60; i++) speed60 = applyDtFriction(speed60, 0.93, 1 / 60);

    let speed144 = 80;
    for (let i = 0; i < 144; i++) speed144 = applyDtFriction(speed144, 0.93, 1 / 144);

    expect(speed144).toBeCloseTo(speed60, 4);
  });

  it('rejects landing inside Phantom Zone Void Pits (prevents surface bounce loop)', () => {
    const voidPits = [
      { u: 0.11, lat: -5.8, halfU: 0.0075, halfW: 4.2 },
      { u: 0.63, lat: -5.6, halfU: 0.0075, halfW: 4.2 },
    ];
    expect(isInsideVoidPit(0.63, -5.6, voidPits)).toBe(true);
    expect(isInsideVoidPit(0.632, -3.0, voidPits)).toBe(true);
    // Safe lane beside the pit
    expect(isInsideVoidPit(0.63, 4.5, voidPits)).toBe(false);
    // Boost pad moved to u: 0.655 is completely clear of voidPit[2]
    expect(isInsideVoidPit(0.655, 0, voidPits)).toBe(false);
  });

  it('detects finish-line crossings in both forward (+1) and reversed (-1) directions', () => {
    expect(didCrossFinishLine(0.992, 0.004, 1, 12, 0)).toBe(true);
    expect(didCrossFinishLine(0.004, 0.992, -1, 12, 0)).toBe(true);
    expect(didCrossFinishLine(0.088, 0.098, 1, 12, 0.095)).toBe(true);
    expect(didCrossFinishLine(0.098, 0.088, 1, 12, 0.095)).toBe(false);
  });
});
