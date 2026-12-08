import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import {
  bridgeCycleTime,
  bollardAmount,
  isEntryBlocked,
  bridgePhase,
  secondsUntilClose,
  secondsUntilOpen,
  funnelMinLat,
} from '../src/utils/drawbridgeTiming.js';

globalThis.THREE = THREE;
const { COURSES, GRAND_PRIXS } = await import('../src/data/courses.js');

const harbour = COURSES.find((c) => c.id === 'harbour');
const db = harbour.drawbridge;

describe('Clocktower Harbour drawbridge', () => {
  it('replaces Watchtower in the same slot and cup', () => {
    expect(COURSES.find((c) => c.id === 'watchtower')).toBeUndefined();
    expect(COURSES.indexOf(harbour)).toBe(11);
    expect(GRAND_PRIXS[2].courseIndices).toContain(11);
  });

  it('keeps the bridge gap and bollard funnel inside the split, before the split ends', () => {
    const sp = harbour.splits[db.splitIdx];
    expect(db.funnelStartU).toBeLessThan(db.armU);
    expect(db.armU).toBeLessThan(sp.start);
    expect(db.gateEndU).toBeGreaterThan(sp.start);
    // Funnel keeps guiding until the forks are fully separated (end of the split's 22% ramp)
    expect(db.gateEndU).toBeGreaterThanOrEqual(sp.start + (sp.end - sp.start) * 0.22);
    expect(db.gapU - db.gapHalfU).toBeGreaterThan(sp.start + (sp.end - sp.start) * 0.22);
    expect(db.gapU + db.gapHalfU).toBeLessThan(sp.end - (sp.end - sp.start) * 0.22);
  });

  it('runs open -> warning -> closing -> closed -> opening -> open each cycle', () => {
    expect(bridgePhase(db, 0)).toBe('open');
    expect(bridgePhase(db, db.warnAt + 0.1)).toBe('warning');
    expect(bridgePhase(db, db.armDownAt + 0.1)).toBe('closing');
    expect(bridgePhase(db, db.armDownAt + db.armMoveDur + 0.1)).toBe('closed');
    expect(bridgePhase(db, db.armUpAt + 0.1)).toBe('opening');
    expect(bridgePhase(db, db.period - 0.01)).toBe('open');
    expect(bridgeCycleTime(db, db.period * 3 + 2)).toBeCloseTo(2);
  });

  it('only blocks entry once the bollards are mostly up, and always warns first', () => {
    expect(isEntryBlocked(db, db.warnAt + 0.5)).toBe(false);
    expect(bollardAmount(db, db.armDownAt)).toBe(0);
    expect(isEntryBlocked(db, db.armDownAt + db.armMoveDur)).toBe(true);
    expect(isEntryBlocked(db, db.armUpAt + db.armMoveDur)).toBe(false);
    // At least ~1s of amber warning before anything rises
    expect(db.armDownAt - db.warnAt).toBeGreaterThanOrEqual(1);
    // Leaves only lift after the entry is blocked, and are down before it reopens
    expect(db.leavesUpAt).toBeGreaterThanOrEqual(db.armDownAt + db.armMoveDur);
    expect(db.leavesDownAt + db.leafMoveDur).toBeLessThanOrEqual(db.armUpAt);
  });

  it('never counts more than one full open window until close (HUD bar stays within 100%)', () => {
    const openWindow = db.period - (db.armUpAt + db.armMoveDur) + db.armDownAt;
    for (let tc = 0; tc < db.period; tc += 0.05) {
      expect(secondsUntilClose(db, tc)).toBeLessThanOrEqual(openWindow + 1e-9);
    }
  });

  it('counts down to close and to reopen', () => {
    expect(secondsUntilClose(db, 0)).toBeCloseTo(db.armDownAt);
    expect(secondsUntilClose(db, db.period - 1)).toBeCloseTo(1 + db.armDownAt);
    expect(secondsUntilOpen(db, db.armDownAt + 2)).toBeCloseTo(db.armUpAt + db.armMoveDur - db.armDownAt - 2);
    expect(secondsUntilOpen(db, 1)).toBe(0);
  });

  it('funnels from the left edge to just right of centre, and ignores cars outside the funnel', () => {
    const halfW = harbour.width / 2;
    expect(funnelMinLat(db, db.funnelStartU - 0.01, halfW)).toBe(-Infinity);
    expect(funnelMinLat(db, db.funnelStartU, halfW)).toBeCloseTo(-halfW + 1.2);
    expect(funnelMinLat(db, db.armU, halfW)).toBeCloseTo(4.5);
    expect(funnelMinLat(db, (db.armU + db.gateEndU) / 2, halfW)).toBeCloseTo(4.5);
    expect(funnelMinLat(db, db.gateEndU + 0.001, halfW)).toBe(-Infinity);
  });
});
