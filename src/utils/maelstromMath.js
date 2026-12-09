// Pure helpers for the Maelstrom whirlpool (no DOM / three.js, so unit-testable).
//
// The funnel spirals down ~2.25 turns. Inside it a sideways pull drags cars toward the inner
// edge (stronger the deeper you are). The inner edge is a churning "drain lip" that bleeds
// speed; the outer "high line" rides the bank and gives a speed bonus. After the bottom, a
// steep climb uses real grade physics: gravity bleeds speed, so carry speed or save a boost.

export const wrap01 = (u) => ((u % 1) + 1) % 1;

export const smooth01 = (x) => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};

/** Progress (0..1) through a { start, end } zone for track position u, or -1 when outside. */
export function zoneProgress(zone, u) {
  if (!zone) return -1;
  const w = wrap01(u);
  const span = wrap01(zone.end - zone.start);
  let d = wrap01(w - zone.start);
  if (d > 1 - 1e-9) d = 0; // float noise just below the zone start
  if (d > span) return -1;
  return span > 0 ? d / span : 0;
}

/** Ease-in / ease-out envelope over a zone so forces never switch on with a jolt. */
export function zoneEnvelope(p, fadeIn = 0.06, fadeOut = 0.04) {
  if (p < 0 || p > 1) return 0;
  return Math.min(smooth01(p / fadeIn), smooth01((1 - p) / fadeOut));
}

/** Sideways pull speed (m/s, always >= 0) toward the funnel's inner edge at track position u. */
export function vortexPullSpeed(m, u) {
  const p = zoneProgress(m.funnel, u);
  if (p < 0) return 0;
  return (m.pullMin + (m.pullMax - m.pullMin) * p) * zoneEnvelope(p);
}

/**
 * How strongly the banked funnel holds a car in the turn (0..1). At 1 the road's curve no
 * longer flings a hands-off car outward, so the whirlpool's pull wins and you must steer OUT
 * to hold the high line.
 */
export function funnelHold(m, u) {
  return zoneEnvelope(zoneProgress(m.funnel, u));
}

/** Extra road bank (radians, >= 0) leaning the road into the funnel at track position u. */
export function funnelBank(m, u) {
  const p = zoneProgress(m.funnel, u);
  if (p < 0) return 0;
  return (m.bankMin + (m.bankMax - m.bankMin) * p) * zoneEnvelope(p, 0.08, 0.06);
}

/**
 * Which band of the funnel road a car is in. inwardSign is +1 when the funnel centre is on
 * the track's +lat side. Returns 'drain' (inner edge), 'high' (outer edge) or 'mid'.
 */
export function funnelBand(m, lat, inwardSign, halfWidth) {
  const inside = lat * inwardSign; // + toward the centre
  if (inside > halfWidth - m.drainWidth) return 'drain';
  if (inside < -(halfWidth - m.highLineWidth)) return 'high';
  return 'mid';
}

/**
 * Grade effects for a car driving at grade g (rise / run, + uphill in the car's direction).
 * Returns { accel, topSpeedMult, topSpeedAdd }:
 *  - accel: gravity along the road (m/s^2, negative uphill), always applied
 *  - topSpeedMult: uphill cap shrink (steeper = lower cap)
 *  - topSpeedAdd: downhill cap bonus (m/s)
 */
export function gradeEffects(m, g) {
  const grade = Number.isFinite(g) ? g : 0;
  const up = Math.min(Math.max(grade, 0), 0.3);
  const down = Math.min(Math.max(-grade, 0), 0.2);
  return {
    accel: -m.gradeGravity * grade,
    topSpeedMult: 1 - up * m.climbCapLoss,
    topSpeedAdd: down * m.descentBonus,
  };
}

/**
 * Speed above the cap on a climb bleeds off physically (drag here; gravity is applied separately
 * through gradeEffects().accel) instead of snapping down, so speed you carry into the wall really
 * carries you up it. Pass the speed BEFORE throttle: the engine can't push you past the cap.
 */
export function climbBleed(m, speed, cap, dt) {
  if (speed <= cap) return speed;
  return Math.max(cap, speed - m.climbDrag * dt);
}
