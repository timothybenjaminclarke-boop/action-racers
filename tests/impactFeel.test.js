import { describe, it, expect } from 'vitest';
import {
  SPIN_TURNS,
  HIT_BOUNCE_SEC,
  LAUNCH_SEC,
  HIT_SPEED_KEEP,
  startSpinOut,
  startLaunch,
  advanceImpactFeel,
  approach01,
  easeOutBack,
  easeInBack,
} from '../src/utils/impactFeel.js';

const run = (r, seconds, dt = 1 / 60) => {
  const steps = Math.round(seconds / dt);
  const log = [];
  for (let i = 0; i < steps; i++) { advanceImpactFeel(r, dt); log.push({ ...r }); }
  return log;
};

describe('Powerup impact feel', () => {
  it('spins out smoothly: monotonic, slowing down, ending exactly facing forward', () => {
    const r = { speed: 60 };
    startSpinOut(r, 1.9);
    expect(r.speed).toBeCloseTo(60 * HIT_SPEED_KEEP);
    const log = run(r, 2.0);
    const angles = log.filter((s) => s.spinTimer > 0).map((s) => s.spinAngle);
    for (let k = 1; k < angles.length; k++) expect(angles[k]).toBeGreaterThanOrEqual(angles[k - 1]);
    // Early steps turn faster than late steps (eases out)
    const early = angles[5] - angles[4];
    const late = angles[angles.length - 2] - angles[angles.length - 3];
    expect(early).toBeGreaterThan(late * 4);
    // Just before the end it's almost exactly two full turns, so resetting to 0 is invisible
    expect(angles[angles.length - 1]).toBeGreaterThan(Math.PI * 2 * SPIN_TURNS - 0.02);
    expect(r.spinAngle).toBe(0);
  });

  it('pops the car up on a hit and lands it back on the road', () => {
    const r = { speed: 50 };
    startSpinOut(r, 1.5);
    const log = run(r, HIT_BOUNCE_SEC + 0.1);
    const peak = Math.max(...log.map((s) => s.hitLift));
    expect(peak).toBeGreaterThan(0.9);
    expect(log[log.length - 1].hitLift).toBe(0);
  });

  it('launches smoothly up to the target speed without overshooting or ever slowing the car', () => {
    const r = { speed: 30 };
    startLaunch(r, 85);
    const log = run(r, LAUNCH_SEC + 0.05);
    for (let k = 1; k < log.length; k++) expect(log[k].speed).toBeGreaterThanOrEqual(log[k - 1].speed);
    expect(Math.max(...log.map((s) => s.speed))).toBeLessThanOrEqual(85);
    expect(log[Math.round(LAUNCH_SEC * 60) - 1].speed).toBeGreaterThan(75);
    // A car already faster than the target keeps its speed
    const fast = { speed: 100 };
    startLaunch(fast, 85);
    run(fast, 0.3);
    expect(fast.speed).toBe(100);
  });

  it('eases visibility in and out at a fixed rate, and the pop curves start/end where expected', () => {
    let v = 0;
    for (let i = 0; i < 6; i++) v = approach01(v, true, 6, 1 / 60);
    expect(v).toBeCloseTo(0.6, 5);
    for (let i = 0; i < 60; i++) v = approach01(v, false, 6, 1 / 60);
    expect(v).toBe(0);
    expect(easeOutBack(0)).toBeCloseTo(0);
    expect(easeOutBack(1)).toBeCloseTo(1);
    expect(Math.max(...[0.5, 0.6, 0.7, 0.8].map(easeOutBack))).toBeGreaterThan(1); // overshoot = "pop"
    expect(easeInBack(1)).toBeCloseTo(1);
    expect(easeInBack(0.2)).toBeLessThan(0); // wind-up before shrinking away
  });
});
