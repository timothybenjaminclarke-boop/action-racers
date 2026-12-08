// Pure timing helpers for the Clocktower Harbour drawbridge (no DOM / three.js, so unit-testable).
// All times are seconds of the shared race clock, so Online 2P host and guest stay in phase.

function ramp(t, start, dur) {
  if (t <= start) return 0;
  if (t >= start + dur) return 1;
  return (t - start) / dur;
}

/** Position within the current bridge cycle, in [0, period). */
export function bridgeCycleTime(db, time) {
  const p = db.period;
  return ((time % p) + p) % p;
}

/** Index of the current cycle (used to make once-per-cycle decisions). */
export function bridgeCycleIndex(db, time) {
  return Math.floor(time / db.period);
}

/** How far the entry bollards have risen: 0 = flush with the road, 1 = fully up. */
export function bollardAmount(db, tc) {
  if (tc < db.armDownAt) return 0;
  if (tc < db.armUpAt) return ramp(tc, db.armDownAt, db.armMoveDur);
  return 1 - ramp(tc, db.armUpAt, db.armMoveDur);
}

/** True while the bollards are high enough to block entry to the bridge fork. */
export function isEntryBlocked(db, tc) {
  return bollardAmount(db, tc) >= 0.6;
}

/** 'open' | 'warning' | 'closing' | 'closed' | 'opening' */
export function bridgePhase(db, tc) {
  if (tc < db.warnAt) return 'open';
  if (tc < db.armDownAt) return 'warning';
  if (tc < db.armDownAt + db.armMoveDur) return 'closing';
  if (tc < db.armUpAt) return 'closed';
  if (tc < db.armUpAt + db.armMoveDur) return 'opening';
  return 'open';
}

/** Seconds until the bridge fork closes (0 while it is closing/closed/opening). */
export function secondsUntilClose(db, tc) {
  const phase = bridgePhase(db, tc);
  if (phase !== 'open' && phase !== 'warning') return 0;
  return tc < db.armDownAt ? db.armDownAt - tc : db.period - tc + db.armDownAt;
}

/** Seconds until the bridge fork reopens (0 while open or in warning). */
export function secondsUntilOpen(db, tc) {
  const phase = bridgePhase(db, tc);
  if (phase === 'open' || phase === 'warning') return 0;
  return Math.max(0, db.armUpAt + db.armMoveDur - tc);
}

/**
 * Leftmost lateral position a car may hold while entry is blocked, given its track position u.
 * Bollards run diagonally from the left road edge at funnelStartU to just right of centre at armU,
 * then hold that line until gateEndU. Returns -Infinity outside the funnel.
 */
export function funnelMinLat(db, u, halfW, dividerLat = 4.5, carMargin = 1.2) {
  if (u < db.funnelStartU || u > db.gateEndU) return -Infinity;
  if (u <= db.armU) {
    const t = (u - db.funnelStartU) / Math.max(1e-6, db.armU - db.funnelStartU);
    return (-halfW + carMargin) + t * (dividerLat - (-halfW + carMargin));
  }
  return dividerLat;
}
