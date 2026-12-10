// Pure helpers for Metropolis Rooftops (no DOM / three.js, so unit-testable).

export const wrap01 = (u) => ((u % 1) + 1) % 1;

export function inZone(zone, u) {
  const span = wrap01(zone.end - zone.start);
  let d = wrap01(wrap01(u) - zone.start);
  if (d > 1 - 1e-9) d = 0;
  if (d > span) return -1;
  return span > 0 ? d / span : 0;
}

/**
 * Grind-cable balance: an unstable lean you recover by steering AWAY from it (the car slides toward
 * the lean on screen, so steering back to the middle is the instinctive move).
 * lean' = instability * lean + gust + correction * steer. |lean| >= FALL_LEAN and you fall.
 */
export const CABLE = { instability: 2.4, correction: 3.2, gust: 0.9, fallLean: 1.0, grindSpeed: 32 };

export function cableGust(time, u) {
  return Math.sin(time * 3.1 + u * 40) * 0.6 + Math.sin(time * 1.7 + 1.3) * 0.4;
}

export function stepLean(lean, steer, gust, dt) {
  return lean + (CABLE.instability * lean + CABLE.gust * gust + CABLE.correction * steer) * dt;
}

/** The steering that best holds a given lean upright (what a perfect driver would do). */
export function balancingSteer(lean, gust) {
  const s = -((CABLE.instability * lean + CABLE.gust * gust) / CABLE.correction + lean * 0.8);
  return Math.max(-1, Math.min(1, s));
}

export function fallsOff(lean) {
  return Math.abs(lean) >= CABLE.fallLean;
}
