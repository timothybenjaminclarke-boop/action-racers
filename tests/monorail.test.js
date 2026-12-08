import { describe, it, expect } from 'vitest';
import { timeSinceDeparture, secondsUntilDeparture, trainSpan, slipstreamZone } from '../src/utils/monorailMath.js';
import { COURSES, GRAND_PRIXS } from '../src/data/courses.js';

const monorail = COURSES.find((c) => c.id === 'monorail');
const mono = monorail.monorail;
const L = 2312; // measured track length (m)

describe('Monorail Junction train', () => {
  it('replaces Phantom Nexus in the same slot and cup', () => {
    expect(COURSES.find((c) => c.id === 'phantom')).toBeUndefined();
    expect(COURSES.indexOf(monorail)).toBe(2);
    expect(GRAND_PRIXS[1].courseIndices).toContain(2);
  });

  it('keeps the beam lane on the road and clear of boost pads', () => {
    expect(Math.abs(mono.beamLat) + mono.laneHalfW).toBeLessThanOrEqual(monorail.width / 2);
    for (const pad of monorail.boostPads) {
      expect(pad.u < mono.startU || pad.u > mono.endU).toBe(true);
    }
  });

  it('keeps the beam and portals above the chase camera (~5.9 m over the road, ~6.6 m mid-hop)', () => {
    const CAMERA_MAX = 5.9 + 0.72;
    const beamBottom = mono.height - 1.2 - 1.3; // tube centre 1.2 below height, radius 1.3
    const portalBottom = mono.height - 1.5;
    expect(beamBottom - CAMERA_MAX).toBeGreaterThanOrEqual(1.5);
    expect(portalBottom - CAMERA_MAX).toBeGreaterThanOrEqual(2.5);
  });

  it('runs a timetable: nothing before the first departure, then one train every period', () => {
    expect(timeSinceDeparture(mono, 0)).toBe(-1);
    expect(trainSpan(mono, 0, L)).toBeNull();
    expect(secondsUntilDeparture(mono, 0)).toBeCloseTo(mono.firstDeparture);
    expect(timeSinceDeparture(mono, mono.firstDeparture + mono.period + 1)).toBeCloseTo(1);
    expect(secondsUntilDeparture(mono, mono.firstDeparture + 1)).toBeCloseTo(mono.period - 1);
  });

  it('moves the train down the straight and retires it once the tail reaches the tunnel', () => {
    const t0 = mono.firstDeparture;
    const a = trainSpan(mono, t0 + 1, L);
    const b = trainSpan(mono, t0 + 2, L);
    expect(b.noseU - a.noseU).toBeCloseTo(mono.speed / L);
    expect(a.noseU - a.tailU).toBeCloseTo(mono.trainLen / L);
    const runSec = ((mono.endU - mono.startU) * L + mono.trainLen) / mono.speed;
    expect(trainSpan(mono, t0 + runSec + 0.05, L)).toBeNull();
    // The train is out long enough to matter, but not most of the time
    expect(runSec).toBeGreaterThan(3);
    expect(runSec).toBeLessThan(mono.period * 0.6);
  });

  it('only tows cars in the beam lane, under or just behind the train', () => {
    const t = mono.firstDeparture + 2.5;
    const span = trainSpan(mono, t, L);
    const mid = (span.noseU + span.tailU) / 2;
    expect(slipstreamZone(mono, t, L, mid, mono.beamLat)).toBe('under');
    expect(slipstreamZone(mono, t, L, span.tailU - 20 / L, mono.beamLat + 3)).toBe('wake');
    expect(slipstreamZone(mono, t, L, span.tailU - (mono.wakeLen + 10) / L, mono.beamLat)).toBeNull();
    expect(slipstreamZone(mono, t, L, mid, mono.beamLat + mono.laneHalfW + 1)).toBeNull();
    expect(slipstreamZone(mono, t, L, span.noseU + 0.01, mono.beamLat)).toBeNull();
  });
});
