// Pure helpers for Crossfire Foundry (no DOM / three.js, so unit-testable).
//
// The lap is a braided trefoil: the road crosses itself three times. At each crossing the upper
// strand jumps a gap over the lower road. Jumps are tethered arcs (height is a function of
// distance along the road), so a car can never fly off the course. Crusher pistons guard two of
// the landings; conveyor floors push cars sideways; slag strips on the outside of the corners
// have almost no grip.

export const wrap01 = (u) => ((u % 1) + 1) % 1;

/** Signed shortest distance a - b around the lap (-0.5..0.5). */
export function du(a, b) {
  let d = wrap01(a) - wrap01(b);
  if (d > 0.5) d -= 1;
  if (d < -0.5) d += 1;
  return d;
}

/** Progress (0..1) through a { start, end } zone for track position u, or -1 when outside. */
export function inZone(zone, u) {
  const span = wrap01(zone.end - zone.start);
  let d = wrap01(wrap01(u) - zone.start);
  if (d > 1 - 1e-9) d = 0;
  if (d > span) return -1;
  return span > 0 ? d / span : 0;
}

// ---------------------------------------------------------------------------------------------
// Crossover jumps: { takeoffU, landU, height, gapStart, gapEnd }

export function jumpProgress(j, u) {
  return inZone({ start: j.takeoffU, end: j.landU }, u);
}

/**
 * Height above the road at arc progress p (0..1): a parabola peaking at j.height. A car keeps its
 * speed in the air (no throttle or brake until it lands), so p advances evenly in time and this is
 * a true ballistic arc: constant downward acceleration, rising fast off the lip and dropping faster
 * and faster onto the landing.
 */
export function jumpHeight(j, p) {
  if (p <= 0 || p >= 1) return 0;
  return 4 * j.height * p * (1 - p);
}

/** Slope of the arc (height gained per metre along the road) at progress p over a span of spanLen metres. */
export function jumpSlope(j, p, spanLen) {
  if (p <= 0 || p >= 1 || !(spanLen > 0)) return 0;
  return (4 * j.height * (1 - 2 * p)) / spanLen;
}

/** True when a car moving prevU -> u crossed the takeoff line this frame (forward only). */
export function crossesTakeoff(j, prevU, u) {
  const a = du(prevU, j.takeoffU);
  const b = du(u, j.takeoffU);
  return a < 0 && b >= 0 && b - a < 0.02;
}

/** The road is missing over the lower strand. */
export function inGap(j, u) {
  return inZone({ start: j.gapStart, end: j.gapEnd }, u) >= 0;
}

/**
 * Landing grade from how straight the car is when it touches down.
 * |yaw| (radians off the road direction) -> 'clean' | 'ok' | 'skid'.
 */
export function landingGrade(yaw, cleanMax = 0.08, skidMin = 0.2) {
  const a = Math.abs(Number.isFinite(yaw) ? yaw : 0);
  if (a <= cleanMax) return 'clean';
  if (a >= skidMin) return 'skid';
  return 'ok';
}

// ---------------------------------------------------------------------------------------------
// Crusher pistons: { start, end, period, side, offset }. Each covers half the road (side -1/+1)
// and slams on a fixed cycle off the race clock, so every client agrees.
// Cycle (seconds from the piston's own zero): warn 0..warn, slam warn..warn+slam (crushing),
// rise after that, then idle.

export const PISTON_TIMING = { warn: 0.8, slam: 0.45, rise: 0.6 };

export function pistonPhase(p, time) {
  const T = PISTON_TIMING;
  const tc = wrap01((time - (p.offset || 0)) / p.period) * p.period;
  if (tc < T.warn) return { phase: 'warn', drop: 0, t: tc / T.warn };
  if (tc < T.warn + T.slam) {
    const k = (tc - T.warn) / T.slam;
    return { phase: 'slam', drop: Math.min(1, k / 0.25), t: k };
  }
  if (tc < T.warn + T.slam + T.rise) {
    const k = (tc - T.warn - T.slam) / T.rise;
    return { phase: 'rise', drop: 1 - k, t: k };
  }
  return { phase: 'idle', drop: 0, t: 0 };
}

/** Lateral footprint: the piston's half of the road, overlapping the middle a little, so there is
 *  no safe centre line: you have to pick a side. */
export function underPiston(p, lat, overlap = 0.6) {
  return lat * p.side > -overlap;
}

/** True when a car at (u, lat) gets crushed at this moment. */
export function crushes(p, time, u, lat) {
  if (inZone(p, u) < 0 || !underPiston(p, lat)) return false;
  const ph = pistonPhase(p, time);
  // Slamming down, or still low on the way back up: either way you can't drive through it
  return (ph.phase === 'slam' || ph.phase === 'rise') && ph.drop > 0.6;
}

/** Seconds until this piston next starts crushing (0 if it is crushing now). */
export function secondsUntilSlam(p, time) {
  const T = PISTON_TIMING;
  const tc = wrap01((time - (p.offset || 0)) / p.period) * p.period;
  if (tc >= T.warn && tc < T.warn + T.slam) return 0;
  return tc < T.warn ? T.warn - tc : p.period - tc + T.warn;
}

/**
 * Which side (-1 / +1) stays clear for the whole time the car is under the pistons
 * (arrive .. leave, in race-clock seconds). Falls back to the side whose slam comes latest.
 */
export function safeSideForWindow(pistons, arrive, leave) {
  let best = null;
  let bestScore = -Infinity;
  for (const p of pistons) {
    let firstCrush = Infinity;
    for (let t = arrive; t <= leave + 1e-6; t += 0.04) {
      const ph = pistonPhase(p, t);
      if ((ph.phase === 'slam' || ph.phase === 'rise') && ph.drop > 0.6) { firstCrush = t; break; }
    }
    // Clear for the whole window wins; otherwise the later the crush, the better
    const score = firstCrush === Infinity ? 1e6 + secondsUntilSlam(p, leave) : firstCrush;
    if (score > bestScore) {
      bestScore = score;
      best = p.side;
    }
  }
  return best;
}

/** Which side (-1 / +1) is safer to be on at `time`, given the pistons over one landing. */
export function saferSide(pistons, time) {
  let best = -1;
  let bestWait = -Infinity;
  for (const p of pistons) {
    const ph = pistonPhase(p, time);
    // Being under a piston that is slamming / about to slam is the worst; the one with the
    // longest wait until its next slam is the safest
    const wait = ph.phase === 'slam' ? -1 : secondsUntilSlam(p, time);
    if (wait > bestWait) {
      bestWait = wait;
      best = p.side;
    }
  }
  return best;
}

// ---------------------------------------------------------------------------------------------
// Conveyors { start, end, dir, strength } and slag strips { start, end, side, width }

/** Sideways push (m/s) from a conveyor at u, fading near the wall it pushes toward. */
export function conveyorPush(c, u, lat, halfW) {
  const p = inZone(c, u);
  if (p < 0) return 0;
  const ramp = Math.min(1, p / 0.08, (1 - p) / 0.08);
  const toward = Math.sign(c.dir) === Math.sign(lat);
  const edge = toward ? 1 - Math.min(1, Math.max(0, (Math.abs(lat) - (halfW - 4.5)) / 2.5)) : 1;
  return c.dir * c.strength * ramp * edge;
}

export function onSlag(s, u, lat, halfW) {
  if (inZone(s, u) < 0) return false;
  return lat * s.side > halfW - s.width;
}

// ---------------------------------------------------------------------------------------------
// Free-flight jumps. A car leaves the lip (gapStart) under real gravity with its own speed. The
// launch is tuned so a car at FREE_JUMP.designSpeed touches down landPastGapM past the gap; the
// time in the air doesn't depend on speed, so a faster car flies further and a car slower than
// minClearSpeed drops into the gap.

export const FREE_JUMP = { designSpeed: 65, landPastGapM: 22 };

/** Seconds in the air for a gap of gapLenM metres. */
export function freeJumpTime(gapLenM, p = FREE_JUMP) {
  return (gapLenM + p.landPastGapM) / p.designSpeed;
}

/** Upward launch speed that brings the car to dh metres above the lip (dh < 0: below) after T seconds. */
export function launchUpSpeed(dh, T, g) {
  return (dh + 0.5 * g * T * T) / T;
}

/** Slowest speed that still reaches the far side of the gap. */
export function minClearSpeed(gapLenM, p = FREE_JUMP) {
  return gapLenM / freeJumpTime(gapLenM, p);
}

/** Height above the lip t seconds after launch. */
export function flightHeight(vUp, g, t) {
  return vUp * t - 0.5 * g * t * t;
}

/** True when a car moving prevU -> u crossed the lip (start of the gap) this frame (forward only). */
export function crossesLip(j, prevU, u) {
  const a = du(prevU, j.gapStart);
  const b = du(u, j.gapStart);
  return a < 0 && b >= 0 && b - a < 0.02;
}
